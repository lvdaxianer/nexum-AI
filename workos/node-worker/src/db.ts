import pg from 'pg'
import { config } from './config.js'
import { log } from './logger.js'

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: config.dbPoolMax })

pool.on('error', (error) => {
  log('error', 'db.pool.error', { message: (error as Error).message })
})

export async function query<T extends pg.QueryResultRow>(text: string, params: unknown[] = []) {
  const started = Date.now()
  const result = await pool.query<T>(text, params)
  const duration = Date.now() - started
  if (duration > 200) log('warn', 'db.slow_query', { duration, rows: result.rowCount })
  return result
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const result = await fn(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}
