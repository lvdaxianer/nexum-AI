import { config } from '../config.js'
import { query, withTransaction } from '../db.js'
import { log } from '../logger.js'

/**
 * SLA 计时与升级。
 *
 * 幂等策略：
 * 1. 先结算「已按 SLA 内完成」的 pending 事件（state -> met），避免把它们误判为超期；
 * 2. 单条事件在事务内做条件更新 state 'pending' -> 'breached' 领取，多 worker 并发下只有一个能领到；
 * 3. 升级事件用 (organization_id, dedupe_key) 唯一约束 + on conflict do nothing 保证不重复插入；
 * 4. 通知用 not exists(同用户 + 同类型 + 同标题 + 同资源) 去重；
 * 5. job_executions 以 job_key 唯一，成功写 success（on conflict do nothing）。
 *
 * 可恢复性：领取与业务写入在同一事务内，任一环节失败整体回滚，事件保持 pending，
 * 下个 tick 自然重试；失败痕迹写入 job_executions（status='failed'，attempts 递增），
 * 达到 max_attempts 后该事件不再被扫描，避免无限重试拖垮调度。
 */

type SlaRow = {
  id: string
  organization_id: string
  ticket_id: string
  policy_id: string | null
  kind: string
  due_at: Date | null
  number: string
  title: string
  priority: string
  status: string
  assignee_id: string | null
}

const KIND_LABEL: Record<string, string> = { response: '首次响应', resolve: '解决' }

export async function runSlaTimers(): Promise<number> {
  const settled = await settleMet()
  if (settled > 0) log('info', 'sla.met', { count: settled })

  const due = await query<SlaRow>(
    `select e.id, e.organization_id, e.ticket_id, e.policy_id, e.kind, e.due_at,
            t.number, t.title, t.priority, t.status, t.assignee_id
       from sla_event e
       join support_ticket t on t.id = e.ticket_id and t.deleted_at is null
      where e.state = 'pending'
        and e.deleted_at is null
        and e.due_at is not null
        and e.due_at <= now()
        and e.kind in ('response', 'resolve')
        and t.status not in ('resolved', 'closed')
        and not exists (
          select 1 from job_executions j
           where j.job_key = e.ticket_id::text || ':escalate:' || e.kind
             and j.job_name = 'sla.breach'
             and j.status = 'failed'
             and j.attempts >= $2
        )
      order by e.due_at asc
      limit $1`,
    [config.batchSize, config.maxAttempts],
  )

  let breached = 0
  for (const event of due.rows) {
    const escalateKey = `${event.ticket_id}:escalate:${event.kind}`
    const payload = JSON.stringify({
      slaEventId: event.id,
      ticketId: event.ticket_id,
      ticketNumber: event.number,
      kind: event.kind,
      dueAt: event.due_at ? new Date(event.due_at).toISOString() : null,
      dimension: 'sla.breach',
    })

    try {
      const claimed = await withTransaction(async (client) => {
        const claim = await client.query(
          `update sla_event
              set state = 'breached', happened_at = coalesce(due_at, now()), updated_at = now()
            where id = $1 and state = 'pending'
            returning id`,
          [event.id],
        )
        if (claim.rowCount === 0) return false

        const label = KIND_LABEL[event.kind] ?? event.kind
        const title = `${label}SLA 已超期：${event.number}`
        const content = `${event.title}（优先级 ${event.priority}，当前状态 ${event.status}）${
          event.due_at ? `，SLA 截止 ${new Date(event.due_at).toISOString()}` : ''
        }，请尽快处理。`

        if (event.assignee_id) {
          await client.query(
            `insert into notifications (user_id, organization_id, type, title, content, resource_type, resource_id)
             select $1, $2, 'ticket.sla_breached', $3, $4, 'support_ticket', $5
              where not exists (
                select 1 from notifications n
                 where n.user_id = $1
                   and n.type = 'ticket.sla_breached'
                   and n.resource_type = 'support_ticket'
                   and n.resource_id = $5
                   and n.title = $3
              )`,
            [event.assignee_id, event.organization_id, title, content, event.ticket_id],
          )
        }

        await client.query(
          `insert into sla_event
             (organization_id, ticket_id, policy_id, kind, due_at, happened_at, state, detail, dedupe_key)
           values ($1, $2, $3, 'escalate', $4, now(), 'applied', $5, $6)
           on conflict (organization_id, dedupe_key) do nothing`,
          [
            event.organization_id,
            event.ticket_id,
            event.policy_id,
            event.due_at,
            `SLA ${event.kind} 超期升级：工单 ${event.number}，原截止 ${event.due_at ? new Date(event.due_at).toISOString() : '未知'}`,
            escalateKey,
          ],
        )

        await client.query(
          `insert into job_executions
             (job_name, job_key, status, attempts, max_attempts, started_at, finished_at, payload)
           values ('sla.breach', $1, 'success', 1, $2, now(), now(), $3)
           on conflict (job_key) do nothing`,
          [escalateKey, config.maxAttempts, payload],
        )

        return true
      })

      if (claimed) {
        breached += 1
        log('info', 'sla.breached', {
          slaEventId: event.id,
          ticketId: event.ticket_id,
          ticketNumber: event.number,
          kind: event.kind,
          assigned: Boolean(event.assignee_id),
        })
      }
    } catch (error) {
      const message = truncate((error as Error).message, 500)
      await recordFailure(escalateKey, message, payload)
      log('error', 'sla.breach_failed', {
        slaEventId: event.id,
        ticketId: event.ticket_id,
        kind: event.kind,
        message,
      })
    }
  }

  return breached
}

/** 把已完成且未超时的 pending 事件标记为 met，避免误报超期。 */
async function settleMet(): Promise<number> {
  const result = await query(
    `with due as (
       select e.id
         from sla_event e
         join support_ticket t on t.id = e.ticket_id
        where e.state = 'pending'
          and e.deleted_at is null
          and e.due_at is not null
          and e.kind in ('response', 'resolve')
          and (
            (e.kind = 'response' and t.first_response_at is not null and t.first_response_at <= e.due_at)
            or (e.kind = 'resolve' and t.resolved_at is not null and t.resolved_at <= e.due_at)
          )
        limit $1
     )
     update sla_event e
        set state = 'met', happened_at = now(), updated_at = now()
       from due
      where e.id = due.id
     returning e.id`,
    [config.batchSize],
  )
  return result.rowCount ?? 0
}

async function recordFailure(jobKey: string, message: string, payload: string): Promise<void> {
  try {
    await query(
      `insert into job_executions
         (job_name, job_key, status, attempts, max_attempts, last_error, started_at, finished_at, payload)
       values ('sla.breach', $1, 'failed', 1, $2, $3, now(), now(), $4)
       on conflict (job_key) do update
         set status = 'failed',
             attempts = job_executions.attempts + 1,
             last_error = excluded.last_error,
             finished_at = now()`,
      [jobKey, config.maxAttempts, message, payload],
    )
  } catch (error) {
    log('error', 'sla.failure_record_failed', { jobKey, message: (error as Error).message })
  }
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value
}
