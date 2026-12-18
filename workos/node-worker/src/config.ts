export const config = {
  port: Number(process.env.WORKOS_WORKER_PORT ?? 8090),
  databaseUrl:
    process.env.WORKOS_DATABASE_URL ??
    `postgres://${process.env.WORKOS_DB_USER ?? 'workos'}:${process.env.WORKOS_DB_PASSWORD ?? 'workos'}@${process.env.WORKOS_DB_HOST ?? 'localhost'}:${process.env.WORKOS_DB_PORT ?? '35432'}/${process.env.WORKOS_DB_NAME ?? 'workos'}`,
  tickMs: Number(process.env.WORKOS_TICK_MS ?? 15000),
  sseTickMs: Number(process.env.WORKOS_SSE_TICK_MS ?? 3000),
  batchSize: Number(process.env.WORKOS_BATCH_SIZE ?? 50),
  dbPoolMax: Number(process.env.WORKOS_WORKER_DB_POOL ?? 10),
  sseConcurrency: Number(process.env.WORKOS_SSE_CONCURRENCY ?? 20),
  maxAttempts: Number(process.env.WORKOS_MAX_ATTEMPTS ?? 3),
  nodeEnv: process.env.NODE_ENV ?? 'development',
}
