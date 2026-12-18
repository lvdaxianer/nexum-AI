import { query } from '../db.js'
import { log } from '../logger.js'

/**
 * 逾期扫描：每个任务每天最多产生一条未读逾期通知，
 * 依靠类型 + 资源 + 日期检查实现幂等，重启后不会重复轰炸。
 */
export async function runOverdueScan(): Promise<number> {
  const overdue = await query<{ id: string; number: string; title: string; assignee_id: string; organization_id: string }>(
    `select t.id, t.number, t.title, t.assignee_id, t.organization_id
       from tasks t
      where t.deleted_at is null
        and t.assignee_id is not null
        and t.due_at < now()
        and t.status not in ('done', 'cancelled')
        and not exists (
          select 1 from notifications n
           where n.user_id = t.assignee_id and n.type = 'task.overdue'
             and n.resource_id = t.id and n.created_at::date = current_date
        )
      limit 200`,
  )

  for (const task of overdue.rows) {
    await query(
      `insert into notifications (user_id, organization_id, type, title, content, resource_type, resource_id)
       values ($1, $2, 'task.overdue', $3, $4, 'task', $5)`,
      [task.assignee_id, task.organization_id, `任务已逾期：${task.number}`, task.title, task.id],
    )
  }
  if (overdue.rowCount) log('info', 'overdue.scanned', { count: overdue.rowCount })
  return overdue.rowCount ?? 0
}
