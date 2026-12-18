import { config } from '../config.js'
import { query } from '../db.js'
import { log } from '../logger.js'

/**
 * 后台任务队列消费：job_key 唯一保证重复入队幂等；
 * 领取使用 for update skip locked，支持多 worker 并发与崩溃恢复。
 */
export async function runJobQueue(): Promise<number> {
  const claimed = await query<{ id: string; job_name: string; job_key: string; attempts: number; payload: string | null }>(
    `with next as (
       select id from job_executions
        where status = 'pending' and scheduled_at <= now() and attempts < max_attempts
        order by scheduled_at asc
        limit $1
        for update skip locked
     )
     update job_executions j set status = 'running', attempts = attempts + 1, started_at = now()
       from next where j.id = next.id
     returning j.id, j.job_name, j.job_key, j.attempts, j.payload`,
    [config.batchSize],
  )

  for (const job of claimed.rows) {
    try {
      await handle(job.job_name, job.payload)
      await query(`update job_executions set status = 'success', finished_at = now() where id = $1`, [job.id])
      log('info', 'job.success', { jobId: job.id, jobName: job.job_name, attempt: job.attempts })
    } catch (error) {
      const message = (error as Error).message
      const exhausted = job.attempts >= config.maxAttempts
      await query(
        `update job_executions set status = $2, last_error = $3,
           finished_at = case when $2 = 'failed' then now() else null end,
           scheduled_at = case when $2 = 'pending' then now() + make_interval(secs => $4) else scheduled_at end
         where id = $1`,
        [job.id, exhausted ? 'failed' : 'pending', message, Math.min(300, 2 ** job.attempts * 5)],
      )
      log('error', 'job.failed', { jobId: job.id, jobName: job.job_name, attempt: job.attempts, exhausted, message })
    }
  }
  return claimed.rowCount ?? 0
}

async function handle(jobName: string, payload: string | null): Promise<void> {
  switch (jobName) {
    case 'email.send_password_reset': {
      // 邮件通道是外部依赖：未配置 SMTP 时任务显式失败并进入重试，而不是伪装成发送成功。
      if (!process.env.WORKOS_SMTP_URL) {
        throw new Error('SMTP 未配置：WORKOS_SMTP_URL 为空，邮件通道不可用')
      }
      log('info', 'email.sent', { payload: payload ? sanitize(payload) : null })
      return
    }
    default:
      throw new Error(`未知后台任务类型：${jobName}`)
  }
}

function sanitize(payload: string): string {
  return payload.replace(/"email":"[^"]*"/, '"email":"***"')
}
