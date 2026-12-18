#!/usr/bin/env node
// Nexum WorkOS 压测工具：真实 HTTP + 并发客户端，统计吞吐、错误率与延迟分位
// 用法示例：
//   TOKEN=xxx PROJECT_ID=yyy SCENARIO=read CONCURRENCY=50 DURATION=20 node script/loadtest.mjs
// 场景：health（静态健康检查）、list（列表首页）、detail（任务详情）、read（列表+详情）、
//      deep（深分页）、write（创建任务+幂等键）、comment（评论）、mixed（混合读写）、
//      ops（运营摘要聚合）、approve（创建→待评审→审批通过全链路）、export（异步导出+轮询完成）

import { randomUUID } from 'node:crypto'

const cfg = {
  api: process.env.API ?? 'http://localhost:8080/api',
  token: process.env.TOKEN ?? '',
  projectId: process.env.PROJECT_ID ?? '',
  taskId: process.env.TASK_ID ?? '',
  scenario: process.env.SCENARIO ?? 'read',
  concurrency: Number(process.env.CONCURRENCY ?? 20),
  duration: Number(process.env.DURATION ?? 15),
  pageSize: Number(process.env.PAGE_SIZE ?? 20),
  deepPage: Number(process.env.DEEP_PAGE ?? 40),
}

if (!cfg.token) {
  console.error('缺少 TOKEN 环境变量')
  process.exit(1)
}

const headers = { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }

async function call(method, path, body, extraHeaders = {}) {
  const res = await fetch(`${cfg.api}${path}`, {
    method,
    headers: { ...headers, ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  // 必须消费响应体，否则连接不会立即释放，压测结果失真
  await res.arrayBuffer()
  return res
}

/** 需要读取响应体的请求：解析一次 JSON 后返回 { status, data }，保持连接可复用 */
async function callJson(method, path, body, extraHeaders = {}) {
  const res = await fetch(`${cfg.api}${path}`, {
    method,
    headers: { ...headers, ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text).data : null
  } catch {
    data = null
  }
  return { status: res.status, data }
}

/** 单次请求：按场景选择真实读写路径，返回 HTTP 状态码 */
async function once(seq) {
  const listPath = `/tasks?projectId=${cfg.projectId}&page=0&size=${cfg.pageSize}`
  switch (cfg.scenario) {
    case 'health':
      // 最小静态请求：衡量框架/网络/鉴权之外的纯服务开销
      return (await call('GET', '/health')).status
    case 'me':
      // 只走鉴权链路 + 用户信息查询，用于隔离鉴权成本
      return (await call('GET', '/auth/me')).status
    case 'list':
      return (await call('GET', listPath)).status
    case 'detail':
      return (await call('GET', `/tasks/${cfg.taskId}`)).status
    case 'read': {
      // 列表 + 详情交替，覆盖列表查询与单条读取
      if (seq % 2 === 0 || !cfg.taskId) return (await call('GET', listPath)).status
      return (await call('GET', `/tasks/${cfg.taskId}`)).status
    }
    case 'deep':
      return (await call('GET', `/tasks?projectId=${cfg.projectId}&page=${cfg.deepPage}&size=50`)).status
    case 'write': {
      // 每次写入使用独立幂等键，测的是正常写入路径的吞吐
      const res = await call('POST', `/tasks?projectId=${cfg.projectId}`, {
        title: `压测任务 ${seq} ${randomUUID().slice(0, 8)}`,
        priority: 'medium',
        type: 'task',
      }, { 'Idempotency-Key': randomUUID() })
      return res.status
    }
    case 'comment':
      return (await call('POST', `/tasks/${cfg.taskId}/comments`, { content: `压测评论 ${seq}` })).status
    case 'ops':
      // 运营摘要：12 个聚合指标 + 负责人分页，含服务端短 TTL 缓存
      return (await call('GET', `/projects/${cfg.projectId}/ops-summary?page=0&size=20`)).status
    case 'approve': {
      // 审批全链路：创建任务 → 进入待评审 → 审批通过。状态码取审批那一步，衡量门禁 + 幂等 + 审计的写入成本
      const created = await callJson('POST', `/tasks?projectId=${cfg.projectId}`, {
        title: `审批压测任务 ${seq} ${randomUUID().slice(0, 8)}`,
      }, { 'Idempotency-Key': randomUUID() })
      if (created.status !== 200 || !created.data?.id) return created.status
      const taskId = created.data.id
      const pushed = await call('PUT', `/tasks/${taskId}`, { status: 'pending_review' })
      if (pushed.status !== 200) return pushed.status
      return (await call('POST', `/tasks/${taskId}/approvals`, { action: 'approve', reason: '压测通过' },
        { 'Idempotency-Key': randomUUID() })).status
    }
    case 'export': {
      // 异步导出：创建任务 → 轮询到 succeeded，衡量落库 + 后台写文件 + 状态查询的端到端耗时
      const created = await callJson('POST', `/projects/${cfg.projectId}/exports`, { type: 'tasks' },
        { 'Idempotency-Key': randomUUID() })
      if (created.status !== 200 || !created.data?.id) return created.status
      const jobId = created.data.id
      for (let i = 0; i < 100; i++) {
        const detail = await callJson('GET', `/exports/${jobId}`)
        if (detail.status !== 200) return detail.status
        if (detail.data?.status === 'succeeded') return 200
        if (detail.data?.status === 'failed') return 500
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      return 408
    }
    default: {
      // 混合读写：3 次读 1 次写，贴近真实办公场景
      if (seq % 4 === 3) {
        return (await call('POST', `/tasks?projectId=${cfg.projectId}`, {
          title: `混压任务 ${seq} ${randomUUID().slice(0, 8)}`,
        }, { 'Idempotency-Key': randomUUID() })).status
      }
      return (await call('GET', listPath)).status
    }
  }
}

function percentile(sorted, ratio) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)
  return sorted[index]
}

async function main() {
  const deadline = Date.now() + cfg.duration * 1000
  const samples = []
  const statuses = new Map()
  let seq = 0
  const startedAt = Date.now()

  async function worker() {
    const mine = []
    while (Date.now() < deadline) {
      const t0 = performance.now()
      let status = 0
      try {
        status = await once(seq++)
      } catch {
        // 网络层失败单独标记为 -1，与业务错误区分
        status = -1
      }
      mine.push([performance.now() - t0, status])
    }
    samples.push(...mine)
  }

  await Promise.all(Array.from({ length: cfg.concurrency }, () => worker()))
  const elapsed = (Date.now() - startedAt) / 1000

  const latencies = samples.map((s) => s[0]).sort((a, b) => a - b)
  for (const [, status] of samples) statuses.set(status, (statuses.get(status) ?? 0) + 1)
  const errors = samples.filter(([, status]) => status < 200 || status >= 400).length
  const report = {
    scenario: cfg.scenario,
    concurrency: cfg.concurrency,
    durationSec: Number(elapsed.toFixed(2)),
    requests: samples.length,
    rps: Number((samples.length / elapsed).toFixed(1)),
    errors,
    errorRate: Number(((errors / Math.max(1, samples.length)) * 100).toFixed(2)),
    latencyMs: {
      p50: Number(percentile(latencies, 0.5).toFixed(1)),
      p95: Number(percentile(latencies, 0.95).toFixed(1)),
      p99: Number(percentile(latencies, 0.99).toFixed(1)),
      max: Number((latencies.at(-1) ?? 0).toFixed(1)),
    },
    statuses: Object.fromEntries([...statuses.entries()].sort((a, b) => b[1] - a[1])),
  }
  console.log(JSON.stringify(report, null, 2))
}

await main()
