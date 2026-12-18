#!/usr/bin/env bash
# 客户端容量校准：并行启动 N 个压测进程，判断客户端是否成为吞吐瓶颈
# 用法：N=4 SCENARIO=list CONCURRENCY=25 DURATION=10 bash script/parallel_clients.sh
set -uo pipefail
N=${N:-2}
SCENARIO=${SCENARIO:-list}
CONCURRENCY=${CONCURRENCY:-25}
DURATION=${DURATION:-10}
TMP=$(mktemp -d)
for i in $(seq 1 "$N"); do
  SCENARIO=$SCENARIO CONCURRENCY=$CONCURRENCY DURATION=$DURATION node script/loadtest.mjs > "$TMP/$i.json" 2>&1 &
done
wait
python3 - "$TMP" "$N" "$SCENARIO" "$CONCURRENCY" <<'PY'
import json, sys, glob, statistics
tmp, n, scenario, conc = sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4])
rows = []
for f in glob.glob(f"{tmp}/*.json"):
    try:
        rows.append(json.loads(open(f).read()))
    except Exception:
        pass
lat = sorted(r["latencyMs"]["p95"] for r in rows)
print(json.dumps({
    "scenario": scenario, "clients": n, "concurrencyPerClient": conc, "totalConcurrency": n * conc,
    "clientProcesses": len(rows), "combinedRps": round(sum(r["rps"] for r in rows), 1),
    "avgProcessRps": round(statistics.mean(r["rps"] for r in rows), 1) if rows else None,
    "p95PerProcess": lat, "errors": sum(r["errors"] for r in rows),
}, ensure_ascii=False))
PY
rm -rf "$TMP"
