type Level = 'debug' | 'info' | 'warn' | 'error'

export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    service: 'nexum-workos-worker',
    event,
    ...fields,
  })
  if (level === 'error') process.stderr.write(line + '\n')
  else process.stdout.write(line + '\n')
}
