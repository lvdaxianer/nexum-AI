import { createHmac } from 'node:crypto'
import { config } from '../config.js'
import { query } from '../db.js'
import { log } from '../logger.js'

/**
 * Webhook 投递、重试与死信。
 *
 * 幂等策略：
 * 1. 只领取 status in ('pending','retrying') 且 next_attempt_at <= now() 的投递，
 *    用 for update skip locked + 条件更新 set status='sending', attempts=attempts+1 领取，
 *    多 worker 并发与崩溃恢复都不会重复投递同一轮；
 * 2. 成功（2xx）后状态变 success，永远不会再被领取；
 * 3. 死信依赖 dead_letter_event(delivery_id) 唯一约束 + on conflict do nothing，
 *    重复执行不会产生重复死信；
 * 4. 每轮尝试写 job_executions(job_name='webhook.delivery', job_key=deliveryId:attempts)，
 *    唯一约束保证同一轮只记录一次。
 *
 * 可恢复性：进程被强杀会把投递留在 'sending'。领取前先把超过 10 分钟未更新的 'sending'
 * 回收为 'retrying'，避免投递永久卡死（at-least-once 语义，极端情况下可能重复投递一次）。
 */

const SENDING_RECLAIM = "interval '10 minutes'"
const MAX_BACKOFF_SECONDS = 300

type DeliveryRow = {
  id: string
  organization_id: string
  subscription_id: string
  event_id: string
  event_type: string
  payload: unknown
  attempts: number
}

type SubscriptionRow = {
  id: string
  target_url: string
  timeout_ms: number
  max_attempts: number
  status: string
  secret_hash: string
}

export async function runWebhookDeliveries(): Promise<number> {
  await reclaimStuck()

  const claimed = await query<DeliveryRow>(
    `with next as (
       select id from webhook_delivery
        where status in ('pending', 'retrying')
          and next_attempt_at <= now()
        order by next_attempt_at asc
        limit $1
        for update skip locked
     )
     update webhook_delivery d
        set status = 'sending', attempts = d.attempts + 1, updated_at = now()
       from next
      where d.id = next.id
     returning d.id, d.organization_id, d.subscription_id, d.event_id, d.event_type, d.payload, d.attempts`,
    [config.batchSize],
  )

  let handled = 0
  for (const delivery of claimed.rows) {
    try {
      await deliver(delivery)
      handled += 1
    } catch (error) {
      // 兜底：任何未预期异常都不能让投递停在 sending，重置为 retrying 交给下轮
      const message = truncate((error as Error).message, 500)
      log('error', 'webhook.delivery_error', { deliveryId: delivery.id, attempt: delivery.attempts, message })
      await query(
        `update webhook_delivery
            set status = 'retrying',
                last_error = $2,
                next_attempt_at = now() + make_interval(secs => 60),
                updated_at = now()
          where id = $1 and status = 'sending'`,
        [delivery.id, message],
      ).catch((inner: Error) => log('error', 'webhook.reset_failed', { deliveryId: delivery.id, message: inner.message }))
      await recordJob(delivery, 'failed', message)
    }
  }

  return handled
}

async function deliver(delivery: DeliveryRow): Promise<void> {
  const jobKey = `${delivery.id}:${delivery.attempts}`
  const payloadText = JSON.stringify(delivery.payload ?? {})

  const subs = await query<SubscriptionRow>(
    `select id, target_url, timeout_ms, max_attempts, status, secret_hash
       from webhook_subscription
      where id = $1 and deleted_at is null`,
    [delivery.subscription_id],
  )
  const subscription = subs.rows[0]

  if (!subscription || subscription.status !== 'active') {
    const reason = subscription ? '订阅未启用' : '订阅不存在或已删除'
    await query(
      `update webhook_delivery
          set status = 'failed', last_error = $2, updated_at = now()
        where id = $1`,
      [delivery.id, reason],
    )
    await recordJob(delivery, 'failed', reason)
    log('warn', 'webhook.skipped', { deliveryId: delivery.id, subscriptionId: delivery.subscription_id, reason })
    return
  }

  const timeoutMs = clamp(subscription.timeout_ms, 100, 30_000)
  const maxAttempts = clamp(subscription.max_attempts, 1, 20)
  const signature = createHmac('sha256', subscription.secret_hash).update(payloadText).digest('hex')

  let responseStatus: number | null = null
  let durationMs = 0
  let errorMessage: string | null = null
  const startedAt = Date.now()

  try {
    const response = await fetch(subscription.target_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-WorkOS-Event': delivery.event_type,
        'X-WorkOS-Delivery': delivery.event_id,
        'X-WorkOS-Signature': signature,
      },
      body: payloadText,
      signal: AbortSignal.timeout(timeoutMs),
    })
    durationMs = Date.now() - startedAt
    responseStatus = response.status
    await response.text().catch(() => '')
    if (!response.ok) errorMessage = `HTTP ${response.status}`
  } catch (error) {
    durationMs = Date.now() - startedAt
    const err = error as Error
    const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError'
    errorMessage = timedOut ? `请求超时（${timeoutMs}ms）` : err.message || '请求失败'
  }

  if (!errorMessage && responseStatus !== null && responseStatus >= 200 && responseStatus < 300) {
    await query(
      `update webhook_delivery
          set status = 'success',
              response_status = $2,
              duration_ms = $3,
              delivered_at = now(),
              last_error = null,
              updated_at = now()
        where id = $1`,
      [delivery.id, responseStatus, durationMs],
    )
    await query(
      `update webhook_subscription
          set consecutive_failures = 0, updated_at = now()
        where id = $1 and consecutive_failures <> 0`,
      [subscription.id],
    )
    await recordJob(delivery, 'success', null, maxAttempts)
    log('info', 'webhook.delivered', {
      deliveryId: delivery.id,
      subscriptionId: subscription.id,
      eventId: delivery.event_id,
      eventType: delivery.event_type,
      attempt: delivery.attempts,
      status: responseStatus,
      durationMs,
    })
    return
  }

  const message = truncate(errorMessage ?? '投递失败', 500)
  const exhausted = delivery.attempts >= maxAttempts

  if (exhausted) {
    await query(
      `update webhook_delivery
          set status = 'dead',
              response_status = $2,
              duration_ms = $3,
              last_error = $4,
              updated_at = now()
        where id = $1`,
      [delivery.id, responseStatus, durationMs, message],
    )
    await query(
      `insert into dead_letter_event (organization_id, delivery_id, subscription_id, reason, payload)
       values ($1, $2, $3, $4, $5)
       on conflict (delivery_id) do nothing`,
      [
        delivery.organization_id,
        delivery.id,
        subscription.id,
        `重试 ${delivery.attempts} 次后仍失败：${message}`,
        payloadText,
      ],
    )
    log('error', 'webhook.dead', {
      deliveryId: delivery.id,
      subscriptionId: subscription.id,
      eventId: delivery.event_id,
      attempts: delivery.attempts,
      status: responseStatus,
      message,
    })
  } else {
    const backoff = Math.min(2 ** delivery.attempts, MAX_BACKOFF_SECONDS)
    await query(
      `update webhook_delivery
          set status = 'retrying',
              response_status = $2,
              duration_ms = $3,
              last_error = $4,
              next_attempt_at = now() + make_interval(secs => $5::int),
              updated_at = now()
        where id = $1`,
      [delivery.id, responseStatus, durationMs, message, backoff],
    )
    log('warn', 'webhook.retry', {
      deliveryId: delivery.id,
      subscriptionId: subscription.id,
      attempt: delivery.attempts,
      maxAttempts,
      backoffSeconds: backoff,
      status: responseStatus,
      message,
    })
  }

  const health = await query<{ consecutive_failures: number; status: string }>(
    `update webhook_subscription
        set consecutive_failures = consecutive_failures + 1,
            status = case
                       when status = 'active' and consecutive_failures + 1 >= max_attempts then 'disabled'
                       else status
                     end,
            updated_at = now()
      where id = $1
      returning consecutive_failures, status`,
    [subscription.id],
  )
  const row = health.rows[0]
  if (row && row.status === 'disabled' && subscription.status === 'active') {
    log('error', 'webhook.subscription_disabled', {
      subscriptionId: subscription.id,
      consecutiveFailures: row.consecutive_failures,
    })
  }

  await recordJob(delivery, 'failed', message, maxAttempts)
}

/** 崩溃恢复：把长时间停留在 sending 的投递放回重试队列。 */
async function reclaimStuck(): Promise<void> {
  const reclaimed = await query(
    `update webhook_delivery
        set status = 'retrying', next_attempt_at = now(), updated_at = now()
      where status = 'sending'
        and updated_at < now() - ${SENDING_RECLAIM}
      returning id`,
  )
  const count = reclaimed.rowCount ?? 0
  if (count > 0) log('warn', 'webhook.reclaimed', { count })
}

async function recordJob(
  delivery: DeliveryRow,
  status: 'success' | 'failed',
  error: string | null,
  maxAttempts = config.maxAttempts,
): Promise<void> {
  try {
    await query(
      `insert into job_executions
         (job_name, job_key, status, attempts, max_attempts, last_error, started_at, finished_at, payload)
       values ('webhook.delivery', $1, $2, $3, $4, $5, now(), now(), $6)
       on conflict (job_key) do nothing`,
      [
        `${delivery.id}:${delivery.attempts}`,
        status,
        delivery.attempts,
        maxAttempts,
        error,
        JSON.stringify({ deliveryId: delivery.id, eventId: delivery.event_id, eventType: delivery.event_type }),
      ],
    )
  } catch (err) {
    log('error', 'webhook.job_record_failed', { deliveryId: delivery.id, message: (err as Error).message })
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(Math.max(value, min), max)
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value
}
