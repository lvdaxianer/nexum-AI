import type { ServerResponse } from 'node:http'
import crypto from 'node:crypto'
import { config } from './config.js'
import { query } from './db.js'
import { log } from './logger.js'

type Client = {
  userId: string
  res: ServerResponse
  lastSeenIso: string
  heartbeat: NodeJS.Timeout
}

const clients = new Set<Client>()

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex')
}

export async function authenticate(token: string): Promise<string | null> {
  const result = await query<{ user_id: string }>(
    `select user_id from user_sessions
      where token_hash = $1 and revoked_at is null and expires_at > now()`,
    [hashToken(token)],
  )
  return result.rows[0]?.user_id ?? null
}

export { clients }

export function attach(userId: string, res: ServerResponse): Client {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write(`event: ready\ndata: ${JSON.stringify({ userId, at: new Date().toISOString() })}\n\n`)
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 15000)
  const client: Client = { userId, res, lastSeenIso: '1970-01-01 00:00:00+00', heartbeat }
  clients.add(client)
  log('info', 'sse.connected', { userId, total: clients.size })
  res.on('close', () => {
    clearInterval(heartbeat)
    clients.delete(client)
    log('info', 'sse.disconnected', { userId, total: clients.size })
  })
  return client
}

const eventTick = config.sseTickMs
const concurrency = Math.max(1, config.sseConcurrency)
let timer: NodeJS.Timeout | undefined
let ticking = false

export function clientCount(): number {
  return clients.size
}

export function startNotificationStream() {
  timer = setInterval(async () => {
    // 上一轮未结束时跳过本轮，避免连接数增长时任务堆积
    if (ticking || clients.size === 0) return
    ticking = true
    try {
      await pushAll([...clients])
    } finally {
      ticking = false
    }
  }, eventTick)
  return () => {
    if (timer) clearInterval(timer)
    for (const client of clients) {
      clearInterval(client.heartbeat)
      client.res.end()
    }
    clients.clear()
  }
}

/** 按批并发推送，单批并发受 WORKOS_SSE_CONCURRENCY 限制，避免打满数据库连接池 */
async function pushAll(targets: Client[]) {
  for (let i = 0; i < targets.length; i += concurrency) {
    await Promise.all(targets.slice(i, i + concurrency).map(pushOne))
  }
}

async function pushOne(client: Client) {
  try {
    const rows = await query<{
      id: string
      type: string
      title: string
      content: string | null
      resource_type: string | null
      resource_id: string | null
      is_read: boolean
      created_at: Date
      created_at_text: string
    }>(
      // cursor 使用 Postgres 文本时间戳（微秒精度），避免 JS Date 截断到毫秒导致同一条通知重复推送
      `select id, type, title, content, resource_type, resource_id, is_read, created_at,
              created_at::text as created_at_text
         from notifications
        where user_id = $1 and created_at > $2::timestamptz
        order by created_at asc, id asc limit 20`,
      [client.userId, client.lastSeenIso],
    )
    for (const row of rows.rows) {
      const { created_at_text, ...payload } = row
      client.res.write(`event: notification\ndata: ${JSON.stringify(payload)}\n\n`)
      client.lastSeenIso = created_at_text
    }
  } catch (error) {
    log('error', 'sse.push_failed', { userId: client.userId, message: (error as Error).message })
  }
}
