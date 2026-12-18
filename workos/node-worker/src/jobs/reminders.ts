import { config } from '../config.js'
import { query } from '../db.js'
import { log } from '../logger.js'

/**
 * 到期提醒扫描：reminders 表以 (task_id, user_id, kind, remind_at) 唯一约束保证幂等，
 * 通过 status pending -> processing 的条件更新保证同一条提醒不会被并发实例重复发送。
 */
export async function runReminders(): Promise<number> {
  const due = await query<{
    id: string
    task_id: string
    user_id: string
    organization_id: string | null
    kind: string
    number: string
    title: string
    due_at: Date | null
  }>(
    `select r.id, r.task_id, r.user_id, r.organization_id, r.kind, t.number, t.title, t.due_at
       from reminders r
       join tasks t on t.id = r.task_id and t.deleted_at is null
      where r.status = 'pending' and r.remind_at <= now()
      order by r.remind_at asc
      limit $1`,
    [config.batchSize],
  )

  let sent = 0
  for (const reminder of due.rows) {
    const claimed = await query(
      `update reminders set status = 'processing', attempts = attempts + 1
        where id = $1 and status = 'pending' returning id`,
      [reminder.id],
    )
    if (claimed.rowCount === 0) continue

    try {
      await query(
        `insert into notifications (user_id, organization_id, type, title, content, resource_type, resource_id)
         select $1, $2, 'task.due_soon', $3, $4, 'task', $5
          where not exists (
            select 1 from notifications
             where user_id = $1 and type = 'task.due_soon' and resource_id = $5 and is_read = false
          )`,
        [
          reminder.user_id,
          reminder.organization_id,
          `任务即将到期：${reminder.number}`,
          `${reminder.title}${reminder.due_at ? `（截止 ${new Date(reminder.due_at).toISOString()}）` : ''}`,
          reminder.task_id,
        ],
      )
      await query(`update reminders set status = 'sent', sent_at = now() where id = $1`, [reminder.id])
      sent += 1
      log('info', 'reminder.sent', { reminderId: reminder.id, taskId: reminder.task_id, kind: reminder.kind })
    } catch (error) {
      const message = (error as Error).message
      const attempts = await query<{ attempts: number }>(`select attempts from reminders where id = $1`, [reminder.id])
      const attempt = attempts.rows[0]?.attempts ?? 1
      const status = attempt >= config.maxAttempts ? 'failed' : 'pending'
      await query(`update reminders set status = $2, last_error = $3 where id = $1`, [reminder.id, status, message])
      log('error', 'reminder.failed', { reminderId: reminder.id, attempt, status, message })
    }
  }
  return sent
}
