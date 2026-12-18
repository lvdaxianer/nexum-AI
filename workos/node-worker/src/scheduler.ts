import { log } from './logger.js'
import { runReminders } from './jobs/reminders.js'
import { runOverdueScan } from './jobs/overdue.js'
import { runJobQueue } from './jobs/jobs.js'
import { runSlaTimers } from './jobs/sla.js'
import { runWebhookDeliveries } from './jobs/webhooks.js'

type Task = { name: string; run: () => Promise<number> }

const tasks: Task[] = [
  { name: 'reminders', run: runReminders },
  { name: 'overdue', run: runOverdueScan },
  { name: 'jobs', run: runJobQueue },
  { name: 'sla', run: runSlaTimers },
  { name: 'webhooks', run: runWebhookDeliveries },
]

export function startScheduler(tickMs: number) {
  let stopped = false
  let running = false
  let timer: NodeJS.Timeout | undefined

  const tick = async () => {
    if (stopped || running) return
    running = true
    for (const task of tasks) {
      if (stopped) break
      const started = Date.now()
      try {
        const affected = await task.run()
        if (affected > 0) log('info', 'scheduler.tick', { task: task.name, affected, duration: Date.now() - started })
      } catch (error) {
        log('error', 'scheduler.error', { task: task.name, message: (error as Error).message })
      }
    }
    running = false
  }

  timer = setInterval(tick, tickMs)
  void tick()

  return async () => {
    stopped = true
    if (timer) clearInterval(timer)
    while (running) await new Promise((resolve) => setTimeout(resolve, 50))
    log('info', 'scheduler.stopped')
  }
}
