import { randomUUID } from "node:crypto"
import type { EventSink, RuntimeEvent, RuntimeEventInput } from "@nexum/core"
import type { NexumEventHub, NexumEventSubscriptionOptions } from "@nexum/persistence"
import type { PostgresDatabase, PostgresTransaction } from "./database.ts"

const HISTORY_LIMIT = 256

/** 创建支持 PostgreSQL 历史回放和实时订阅的 Event Hub。 */
export function createPostgresEventHub(database: PostgresDatabase): NexumEventHub {
  const history = new Map<string, RuntimeEvent[]>()
  const subscribers = new Map<string, Set<Subscriber>>()
  const ready = database.query((sql) => sql`select session_id, payload from nexum_event order by session_id, sequence`).then((rows) => {
    for (const row of rows as unknown as EventRow[]) appendHistory(history, parsePayload<RuntimeEvent>(row.payload))
  })
  const notify = (event: RuntimeEvent): void => {
    for (const subscriber of subscribers.get(event.sessionID) ?? []) subscriber.push(event)
  }
  const hub: NexumEventHub = {
    async append(input: RuntimeEventInput) {
      await ready
      const event = await database.transaction(async (sql) => {
        const eventID = input.eventID ?? randomUUID()
        const [duplicate] = await sql<{ payload: unknown }[]>`select payload from nexum_event where event_id = ${eventID}`
        if (duplicate) return parsePayload<RuntimeEvent>(duplicate.payload)
        const [row] = await sql<{ sequence: number }[]>`insert into nexum_event_sequence (session_id, sequence) values (${input.sessionID}, 1) on conflict (session_id) do update set sequence = nexum_event_sequence.sequence + 1 returning sequence`
        const sequence = row ? Number(row.sequence) : 1
        const committed: RuntimeEvent = {
          ...input,
          eventID,
          occurredAt: input.occurredAt ?? new Date().toISOString(),
          sequence,
        }
        await sql`insert into nexum_event (session_id, sequence, event_id, payload) values (${committed.sessionID}, ${committed.sequence}, ${eventID}, ${JSON.stringify(committed)}::jsonb) on conflict (session_id, sequence) do update set event_id = excluded.event_id, payload = excluded.payload`
        await sql`delete from nexum_event where session_id = ${committed.sessionID} and sequence <= (select coalesce(max(sequence), 0) - ${HISTORY_LIMIT} from nexum_event where session_id = ${committed.sessionID})`
        return committed
      })
      appendHistory(history, event)
      notify(event)
      return event
    },
    async publish(event) {
      await ready
      const inserted = await database.transaction(async (sql) => {
        const eventID = event.eventID ?? `${event.sessionID}:${event.sequence}`
        const [duplicate] = await sql<{ event_id: string }[]>`select event_id from nexum_event where event_id = ${eventID}`
        if (duplicate) return false
        await sql`insert into nexum_event (session_id, sequence, event_id, payload) values (${event.sessionID}, ${event.sequence}, ${eventID}, ${JSON.stringify(event)}::jsonb) on conflict (session_id, sequence) do update set event_id = excluded.event_id, payload = excluded.payload`
        await sql`insert into nexum_event_sequence (session_id, sequence) values (${event.sessionID}, ${event.sequence}) on conflict (session_id) do update set sequence = greatest(nexum_event_sequence.sequence, excluded.sequence)`
        await sql`delete from nexum_event where session_id = ${event.sessionID} and sequence <= (select coalesce(max(sequence), 0) - ${HISTORY_LIMIT} from nexum_event where session_id = ${event.sessionID})`
        return true
      })
      if (!inserted) return
      appendHistory(history, event)
      notify(event)
    },
    subscribe: (sessionID, options) => subscribe(history, subscribers, sessionID, options),
    replay: async (sessionID, options) => {
      await ready
      return replay(history.get(sessionID) ?? [], options)
    },
    lastSequence: (sessionID) => history.get(sessionID)?.at(-1)?.sequence ?? 0,
    nextSequence: (sessionID) => database.transaction(async (sql) => nextSequence(sql, history, sessionID)),
    delete: async (sessionID) => {
      await ready
      await database.query((sql) => sql`delete from nexum_event where session_id = ${sessionID}`)
      history.delete(sessionID)
    },
    ready: () => ready,
  }
  return hub
}

interface EventRow { readonly session_id: string; readonly payload: unknown }
interface Subscriber { readonly push: (event: RuntimeEvent) => void; readonly next: () => Promise<RuntimeEvent> }

async function nextSequence(sql: PostgresTransaction, history: Map<string, RuntimeEvent[]>, sessionID: string): Promise<number> {
  const [row] = await sql<{ sequence: number }[]>`insert into nexum_event_sequence (session_id, sequence) values (${sessionID}, 1) on conflict (session_id) do update set sequence = nexum_event_sequence.sequence + 1 returning sequence`
  const sequence = row ? Number(row.sequence) : (history.get(sessionID)?.at(-1)?.sequence ?? 0) + 1
  return sequence
}

async function* subscribe(
  history: Map<string, RuntimeEvent[]>,
  subscribers: Map<string, Set<Subscriber>>,
  sessionID: string,
  options?: NexumEventSubscriptionOptions,
): AsyncIterable<RuntimeEvent> {
  const subscriber = createSubscriber()
  const current = subscribers.get(sessionID) ?? new Set<Subscriber>()
  current.add(subscriber)
  subscribers.set(sessionID, current)
  try {
    for (const event of replay(history.get(sessionID) ?? [], options)) yield event
    while (true) yield await subscriber.next()
  } finally {
    current.delete(subscriber)
    if (current.size === 0) subscribers.delete(sessionID)
  }
}

function createSubscriber(): Subscriber {
  const queue: RuntimeEvent[] = []
  const waiters: Array<(event: RuntimeEvent) => void> = []
  return { push: (event) => { const waiter = waiters.shift(); if (waiter) waiter(event); else queue.push(event) }, next: () => { const event = queue.shift(); return event ? Promise.resolve(event) : new Promise((resolve) => waiters.push(resolve)) } }
}

function appendHistory(history: Map<string, RuntimeEvent[]>, event: RuntimeEvent): void {
  history.set(event.sessionID, [...(history.get(event.sessionID) ?? []).filter((item) => item.sequence !== event.sequence), event].sort((left, right) => left.sequence - right.sequence).slice(-HISTORY_LIMIT))
}

function replay(events: readonly RuntimeEvent[], options?: NexumEventSubscriptionOptions): RuntimeEvent[] {
  const index = options?.afterEventID === undefined ? -1 : events.findIndex((event) => event.eventID === options.afterEventID)
  const eventSequence = index < 0 ? undefined : events[index]?.sequence
  const cursor = eventSequence === undefined ? options?.afterSequence : Math.max(eventSequence, options?.afterSequence ?? eventSequence)
  return cursor === undefined ? [...events] : events.filter((event) => event.sequence > cursor)
}

function parsePayload<T>(value: unknown): T {
  return typeof value === "string" ? JSON.parse(value) as T : value as T
}

export type PostgresEventSink = EventSink
