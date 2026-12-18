#!/usr/bin/env python3
"""WorkOS 瓶颈归因实验编排器。

按「场景 × 并发 × 重复」执行压测，同时采样服务端与主机侧证据：
- 客户端：requests、RPS、p50/p95/p99、错误率（来自 script/loadtest.mjs）
- 服务端：/api/admin/perf/summary 的路由指标增量、Hikari active/awaiting 峰值
- JVM：API 进程 RSS 与 CPU 时间增量
- PostgreSQL：容器 cgroup CPU 时间增量
结果写入 artifacts/perf/*.jsonl 与 *-summary.md，供文档引用。

用法示例：
  python3 script/perf_matrix.py --scenarios list,detail --levels 1,10,25 --repeat 3
"""

import argparse
import json
import os
import re
import statistics
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "artifacts" / "perf"
API = os.environ.get("API", "http://localhost:8080/api")
TOKEN = os.environ.get("TOKEN", "")
PROJECT_ID = os.environ.get("PROJECT_ID", "")
TASK_ID = os.environ.get("TASK_ID", "")
API_PID = os.environ.get("API_PID", "")
DB_CONTAINER = os.environ.get("DB_CONTAINER", "workos-db")


def sh(cmd, timeout=30):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout).stdout.strip()


def api_cpu_seconds():
    """API 进程累计 CPU 时间（秒），用于算压测期间的 CPU 占用。"""
    out = sh(f"ps -o time= -p {API_PID}")
    if not out:
        return None
    # ps 输出形如 MM:SS.ss / HH:MM:SS / DD-HH:MM:SS，按段数还原为秒
    parts = [float(p) for p in out.replace("-", ":").split(":")]
    seconds = 0.0
    for value in parts:
        seconds = seconds * 60 + value
    return seconds


def api_rss_kb():
    out = sh(f"ps -o rss= -p {API_PID}")
    return int(out) if out else None


def db_cpu_seconds():
    """PG 容器 cgroup v2 CPU 累计使用（秒）。"""
    out = sh(f"docker exec {DB_CONTAINER} sh -lc 'cat /sys/fs/cgroup/cpu.stat 2>/dev/null | head -1'")
    m = re.search(r"usage_usec (\d+)", out)
    return int(m.group(1)) / 1e6 if m else None


def perf_summary():
    if not TOKEN:
        return {}
    req = urllib.request.Request(f"{API}/admin/perf/summary", headers={"Authorization": f"Bearer {TOKEN}"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode()).get("data") or {}
    except Exception:
        return {}


def perf_reset():
    """压测前把服务端指标归零，保证单轮分位数只统计本轮请求。"""
    if not TOKEN:
        return
    req = urllib.request.Request(f"{API}/admin/perf/reset", method="POST",
                                 headers={"Authorization": f"Bearer {TOKEN}"})
    try:
        urllib.request.urlopen(req, timeout=10).read()
    except Exception:
        pass


def route_snapshot(summary):
    return {r["route"]: r for r in (summary.get("requests", {}).get("routes") or [])}


class Sampler(threading.Thread):
    """压测期间 1s 采样 Hikari 与 inflight，记录峰值。"""

    def __init__(self):
        super().__init__(daemon=True)
        self.stop_flag = threading.Event()
        self.max_awaiting = 0
        self.max_active = 0
        self.max_inflight = 0
        self.samples = 0

    def run(self):
        while not self.stop_flag.is_set():
            data = perf_summary()
            pool = data.get("datasource") or {}
            self.max_awaiting = max(self.max_awaiting, pool.get("awaiting") or 0)
            self.max_active = max(self.max_active, pool.get("active") or 0)
            self.max_inflight = max(self.max_inflight, (data.get("requests") or {}).get("inflight") or 0)
            self.samples += 1
            time.sleep(1)

    def stop(self):
        self.stop_flag.set()


def run_once(scenario, concurrency, duration):
    env = dict(os.environ)
    env.update({
        "SCENARIO": scenario, "CONCURRENCY": str(concurrency), "DURATION": str(duration),
        "API": API, "TOKEN": TOKEN, "PROJECT_ID": PROJECT_ID, "TASK_ID": TASK_ID,
    })
    perf_reset()
    before_summary = perf_summary()
    before_routes = route_snapshot(before_summary)
    before_api_cpu = api_cpu_seconds()
    before_db_cpu = db_cpu_seconds()
    before_rss = api_rss_kb()
    sampler = Sampler()
    sampler.start()
    started = time.time()
    proc = subprocess.run(["node", "script/loadtest.mjs"], cwd=ROOT, env=env, capture_output=True, text=True)
    wall = time.time() - started
    sampler.stop()
    sampler.join(timeout=5)
    after_api_cpu = api_cpu_seconds()
    after_db_cpu = db_cpu_seconds()
    after_rss = api_rss_kb()
    after_routes = route_snapshot(perf_summary())

    if proc.returncode != 0:
        return {"error": proc.stderr.strip()[:400], "scenario": scenario, "concurrency": concurrency}

    client = json.loads(proc.stdout)
    # 取本次压测命中的路由（按请求数增量最大者），用于服务端口径对比
    route_key, route_delta = None, None
    for route, after in after_routes.items():
        before = before_routes.get(route, {})
        delta = after.get("count", 0) - before.get("count", 0)
        if delta <= 0:
            continue
        if route_delta is None or delta > route_delta["count"]:
            route_key = route
            route_delta = {"count": delta, "p50": after.get("p50Ms"), "p95": after.get("p95Ms"),
                           "p99": after.get("p99Ms"), "max": after.get("maxMs")}

    return {
        "ts": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "scenario": scenario, "concurrency": concurrency, "wallSec": round(wall, 2),
        "requests": client["requests"], "rps": client["rps"], "errors": client["errors"],
        "errorRate": client["errorRate"], "client": client["latencyMs"], "statuses": client["statuses"],
        "server": {"route": route_key, **(route_delta or {})},
        "pool": {"maxAwaiting": sampler.max_awaiting, "maxActive": sampler.max_active, "maxInflight": sampler.max_inflight},
        "apiCpuSec": round((after_api_cpu - before_api_cpu), 2) if None not in (before_api_cpu, after_api_cpu) else None,
        "dbCpuSec": round((after_db_cpu - before_db_cpu), 2) if None not in (before_db_cpu, after_db_cpu) else None,
        "apiRssKb": {"before": before_rss, "after": after_rss},
    }


def median(values):
    return round(statistics.median(values), 2) if values else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scenarios", default="list")
    ap.add_argument("--levels", default="1,10,25")
    ap.add_argument("--repeat", type=int, default=3)
    ap.add_argument("--duration", type=int, default=5)
    ap.add_argument("--cooldown", type=float, default=1.0)
    ap.add_argument("--tag", default="matrix")
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    out_file = OUT / f"{args.tag}.jsonl"
    scenarios = [s.strip() for s in args.scenarios.split(",") if s.strip()]
    levels = [int(x) for x in args.levels.split(",") if x.strip()]

    with out_file.open("a") as fh:
        for scenario in scenarios:
            # 每个场景先跑一次丢弃结果，剔除 JIT/连接冷启动
            warm = run_once(scenario, levels[0], args.duration)
            print(f"[warmup] {scenario} C={levels[0]} rps={warm.get('rps')} (丢弃)", flush=True)
            time.sleep(args.cooldown)
            for c in levels:
                runs = []
                for i in range(args.repeat):
                    r = run_once(scenario, c, args.duration)
                    r["tag"] = args.tag
                    r["repeat"] = i
                    runs.append(r)
                    fh.write(json.dumps(r, ensure_ascii=False) + "\n")
                    fh.flush()
                    if r.get("error"):
                        print(f"[error] {scenario} C={c}: {r['error']}", flush=True)
                    time.sleep(args.cooldown)
                ok = [r for r in runs if not r.get("error")]
                agg = {
                    "scenario": scenario, "concurrency": c,
                    "rps": median([r["rps"] for r in ok]),
                    "p50": median([r["client"]["p50"] for r in ok]),
                    "p95": median([r["client"]["p95"] for r in ok]),
                    "p99": median([r["client"]["p99"] for r in ok]),
                    "errorRate": median([r["errorRate"] for r in ok]),
                    "serverP95": median([(r["server"] or {}).get("p95") for r in ok if (r["server"] or {}).get("p95") is not None]),
                    "serverP99": median([(r["server"] or {}).get("p99") for r in ok if (r["server"] or {}).get("p99") is not None]),
                    "apiCpu": median([r["apiCpuSec"] for r in ok if r["apiCpuSec"] is not None]),
                    "dbCpu": median([r["dbCpuSec"] for r in ok if r["dbCpuSec"] is not None]),
                    "maxAwaiting": median([r["pool"]["maxAwaiting"] for r in ok]),
                    "maxInflight": median([r["pool"]["maxInflight"] for r in ok]),
                }
                print(json.dumps(agg, ensure_ascii=False), flush=True)

    lines = [json.loads(line) for line in out_file.read_text().splitlines() if line.strip()]
    lines = [r for r in lines if r.get("tag") == args.tag and not r.get("error")]
    md = ["| 场景 | 并发 | RPS | p50 | p95 | p99 | 服务端p95 | 错误率 | API CPU(s) | PG CPU(s) | Hikari等待峰值 |",
          "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    keys = sorted({(r["scenario"], r["concurrency"]) for r in lines})
    for scenario, c in keys:
        group = [r for r in lines if r["scenario"] == scenario and r["concurrency"] == c]
        md.append("| {s} | {c} | {rps} | {p50} | {p95} | {p99} | {sp95} | {err}% | {ac} | {dc} | {aw} |".format(
            s=scenario, c=c, rps=median([r["rps"] for r in group]),
            p50=median([r["client"]["p50"] for r in group]), p95=median([r["client"]["p95"] for r in group]),
            p99=median([r["client"]["p99"] for r in group]),
            sp95=median([(r["server"] or {}).get("p95") for r in group if (r["server"] or {}).get("p95") is not None]),
            err=median([r["errorRate"] for r in group]),
            ac=median([r["apiCpuSec"] for r in group if r["apiCpuSec"] is not None]),
            dc=median([r["dbCpuSec"] for r in group if r["dbCpuSec"] is not None]),
            aw=median([r["pool"]["maxAwaiting"] for r in group])))
    (OUT / f"{args.tag}-summary.md").write_text("\n".join(md) + "\n")
    print("\n".join(md), flush=True)


if __name__ == "__main__":
    main()
