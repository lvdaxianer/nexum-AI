#!/usr/bin/env node
// SSE 长连接压测：连接规模、通知风暴投递时延、断线重连重复消费
// 用法：
//   N=100 MODE=connections node script/sse_bench.mjs
//   MODE=storm BURST=200 node script/sse_bench.mjs
//   MODE=reconnect node script/sse_bench.mjs

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const cfg = {
  worker: process.env.WORKER ?? 'http://localhost:8090',
  token: process.env.TOKEN ?? '',
  userId: process.env.USER_ID ?? '',
  connections: Number(process.env.N ?? 20),
  holdSec: Number(process.env.HOLD ?? 8),
  burst: Number(process.env.BURST ?? 100),
  container: process.env.DB_CONTAINER ?? 'workos-db',
}

function psql(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', '-i', cfg.container, 'psql', '-U', 'workos', '-d', 'workos', '-tAc', sql])
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err))))
  })
}

function percentile(sorted, ratio) {
  if (!sorted.length) return 0
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)]
}

/** 建立一条 SSE 连接，按事件回调；返回关闭函数与统计对象 */
function connect(stats) {
  const url = `${cfg.worker}/events?token=${encodeURIComponent(cfg.token)}`
  const controller = new AbortController()
  const startedAt = performance.now()
  const state = { events: 0, readyMs: null, duplicates: 0, seen: new Set(), closed: false }

  ;(async () => {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'text/event-stream' } })
    if (!res.ok) throw new Error(`SSE 连接失败：${res.status}`)
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let index
      // 按 SSE 事件分隔符切分，逐个解析
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, index)
        buffer = buffer.slice(index + 2)
        if (!chunk.includes('data:')) continue
        const type = /event: (\w+)/.exec(chunk)?.[1] ?? 'message'
        const data = JSON.parse(chunk.slice(chunk.indexOf('data:') + 5).trim())
        if (type === 'ready') state.readyMs = performance.now() - startedAt
        if (type === 'notification') {
          state.events++
          // 同一通知 id 只应投递一次，重复即计入重复消费
          if (state.seen.has(data.id)) state.duplicates++
          else state.seen.add(data.id)
          stats.deliveries.push(performance.now() - startedAt)
          stats.ids.push(data.id)
        }
      }
    }
  })().catch((error) => {
    if (!state.closed) stats.errors.push(String(error.message ?? error))
  })

  return {
    state,
    close: () => {
      state.closed = true
      controller.abort()
    },
  }
}

async function runConnections() {
  const stats = { deliveries: [], ids: [], errors: [] }
  const clients = Array.from({ length: cfg.connections }, () => connect(stats))
  await new Promise((r) => setTimeout(r, 1500))
  const ready = clients.map((c) => c.state.readyMs).filter((v) => v != null)
  const healthStart = performance.now()
  const health = await fetch(`${cfg.worker}/health`).then((r) => r.json())
  const healthMs = performance.now() - healthStart
  await new Promise((r) => setTimeout(r, Math.max(0, cfg.holdSec * 1000 - 1500)))
  clients.forEach((c) => c.close())
  await new Promise((r) => setTimeout(r, 300))
  return {
    mode: 'connections',
    connections: cfg.connections,
    connected: ready.length,
    connectMs: { p50: Number(percentile(ready.sort((a, b) => a - b), 0.5).toFixed(1)), max: Math.round(Math.max(...ready, 0)) },
    workerHealth: { status: health?.data?.status, sseClients: health?.data?.sseClients, latencyMs: health?.data?.latencyMs, healthRttMs: Math.round(healthMs) },
    errors: stats.errors.slice(0, 3),
  }
}

async function runStorm() {
  const stats = { deliveries: [], ids: [], errors: [] }
  const marker = `storm-${randomUUID().slice(0, 8)}`
  const client = connect(stats)
  await new Promise((r) => setTimeout(r, 1500))
  const startedAt = Date.now()
  await psql(
    `insert into notifications (user_id, type, title) select '${cfg.userId}','task_assigned','${marker} #' || g from generate_series(1, ${cfg.burst}) g`,
  )
  const insertedAt = Date.now()
  // 等待投递完成或超时（每条上限 20 条/轮，轮询周期默认 3s）
  const deadline = Date.now() + 120_000
  while (stats.ids.length < cfg.burst && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200))
  const finishedAt = Date.now()
  await new Promise((r) => setTimeout(r, 4000))
  client.close()
  const sorted = stats.deliveries.sort((a, b) => a - b)
  const unique = new Set(stats.ids).size
  return {
    mode: 'storm',
    burst: cfg.burst,
    delivered: stats.ids.length,
    uniqueDelivered: unique,
    duplicates: stats.ids.length - unique,
    missing: cfg.burst - unique,
    insertMs: insertedAt - startedAt,
    deliverAllMs: unique >= cfg.burst ? finishedAt - insertedAt : null,
    deliverLatencyMs: {
      p50: Number(percentile(sorted, 0.5).toFixed(0)),
      p95: Number(percentile(sorted, 0.95).toFixed(0)),
      max: sorted.length ? Math.round(sorted.at(-1)) : null,
    },
    errors: stats.errors.slice(0, 3),
  }
}

async function runReconnect() {
  const stats = { deliveries: [], ids: [], errors: [] }
  const marker = `recon-${randomUUID().slice(0, 8)}`
  await psql(
    `insert into notifications (user_id, type, title) select '${cfg.userId}','task_assigned','${marker} #' || g from generate_series(1, 3) g`,
  )
  const first = connect(stats)
  await new Promise((r) => setTimeout(r, 5000))
  const firstCount = stats.ids.length
  first.close()
  await new Promise((r) => setTimeout(r, 800))
  const second = connect(stats)
  await new Promise((r) => setTimeout(r, 5000))
  second.close()
  const unique = new Set(stats.ids).size
  return {
    mode: 'reconnect',
    firstConnectionEvents: firstCount,
    totalDeliveries: stats.ids.length,
    unique: unique,
    replayedAfterReconnect: stats.ids.length - unique,
    hasLastEventIdSupport: false,
    errors: stats.errors.slice(0, 3),
  }
}

const mode = process.env.MODE ?? 'connections'
const result =
  mode === 'storm' ? await runStorm() : mode === 'reconnect' ? await runReconnect() : await runConnections()
console.log(JSON.stringify(result, null, 2))
