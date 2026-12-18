import http from 'node:http'
import { query } from './db.js'
import { log } from './logger.js'
import { attach, authenticate, clients } from './sse.js'
import { config } from './config.js'

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${config.port}`)
    const traceId = req.headers['x-request-id'] ?? crypto.randomUUID()
    res.setHeader('X-Request-Id', String(traceId))

    if (url.pathname === '/health' || url.pathname === '/api/worker/health') {
      const started = Date.now()
      try {
        await query('select 1')
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            data: {
              service: 'nexum-workos-worker',
              status: 'ok',
              database: 'up',
              sseClients: clients.size,
              latencyMs: Date.now() - started,
              time: new Date().toISOString(),
            },
            traceId,
          }),
        )
      } catch (error) {
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            data: { service: 'nexum-workos-worker', status: 'degraded', database: 'down' },
            error: { code: 'DATABASE_UNAVAILABLE', message: (error as Error).message, details: {} },
            traceId,
          }),
        )
      }
      return
    }

    if (url.pathname === '/events' || url.pathname === '/api/worker/events') {
      const token = url.searchParams.get('token') ?? req.headers.authorization?.replace('Bearer ', '') ?? ''
      if (!token) {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: '缺少访问令牌' } }))
        return
      }
      const userId = await authenticate(token).catch(() => null)
      if (!userId) {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: '令牌无效或会话已失效' } }))
        return
      }
      attach(userId, res)
      return
    }

    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: '未知路径' }, traceId }))
  })
}
