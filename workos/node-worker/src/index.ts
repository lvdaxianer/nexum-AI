import { config } from './config.js'
import { log } from './logger.js'
import { pool } from './db.js'
import { createServer } from './server.js'
import { startNotificationStream } from './sse.js'
import { startScheduler } from './scheduler.js'

const server = createServer()
const stopScheduler = startScheduler(config.tickMs)
const stopStream = startNotificationStream()

server.listen(config.port, () => {
  log('info', 'worker.started', { port: config.port, env: config.nodeEnv, tickMs: config.tickMs })
})

let shuttingDown = false
async function shutdown(signal: string) {
  if (shuttingDown) return
  shuttingDown = true
  log('info', 'worker.shutdown.start', { signal })
  const timer = setTimeout(() => {
    log('error', 'worker.shutdown.forced', { reason: 'graceful timeout' })
    process.exit(1)
  }, 10000)
  server.close()
  stopStream()
  await stopScheduler()
  await pool.end()
  clearTimeout(timer)
  log('info', 'worker.shutdown.done')
  process.exit(0)
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  log('error', 'worker.unhandled_rejection', { reason: String(reason) })
})
