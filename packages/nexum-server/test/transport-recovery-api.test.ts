import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumSessionService } from "./test-ports.ts"
import { createInMemoryInteractionStore } from "../../nexum-persistence/src/interaction-store.ts"
import { createNexumEventHub } from "../src/events.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const directories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("replays a bounded event page and exposes an authoritative recovery cursor", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-transport-recovery-project-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  await Promise.all(
    ["prompt.steered", "execution.started", "execution.completed"].map((type, index) =>
      eventHub.publish({ type, sessionID: session.sessionID, sequence: index + 1, data: { index } }),
    ),
  )
  servers.push(await startNexumServer({ port: 0, sessionService, eventHub }))

  const response = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/events?afterSequence=1&limit=1`, servers[0]!.url))
  const body = (await response.json()) as {
    data: { events: readonly { sequence: number }[]; cursor: { latestSequence: number }; nextSequence: number; hasMore: boolean }
  }

  expect(response.status).toBe(200)
  expect(body.data).toMatchObject({ cursor: { latestSequence: 3 }, nextSequence: 3, hasMore: true })
  expect(body.data.events.map((event) => event.sequence)).toEqual([2])
})

test("returns snapshot links when an event cursor has expired", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-transport-expired-project-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  await Promise.all(
    Array.from({ length: 300 }, (_, index) =>
      eventHub.publish({ type: "assistant.text", sessionID: session.sessionID, sequence: index + 1, data: { index } }),
    ),
  )
  servers.push(await startNexumServer({ port: 0, sessionService, eventHub }))

  const response = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/events?afterSequence=1`, servers[0]!.url))
  const body = (await response.json()) as { errorCode: string; data: { cursor: { oldestSequence: number }; snapshot: { state: string } } }

  expect(response.status).toBe(410)
  expect(body).toMatchObject({
    errorCode: "NEXUM_EVENT_CURSOR_EXPIRED",
    data: { cursor: { oldestSequence: 45 }, snapshot: { state: `/api/nexum/session/${session.sessionID}/state` } },
  })
})

test("lists pending and recovery-required interactions with stable request identities", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-interaction-project-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const interactionStore = createInMemoryInteractionStore()
  await interactionStore.save({
    requestID: "permission-001",
    sessionID: session.sessionID,
    status: "pending",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:01.000Z",
    kind: "permission",
    action: "shell",
    resource: "pwd",
  })
  await interactionStore.save({
    requestID: "question-001",
    sessionID: session.sessionID,
    status: "recovery_required",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:02.000Z",
    kind: "question",
    toolCallID: "tool-001",
    questions: [{ header: "确认", question: "继续吗？", options: [{ label: "是", description: "继续" }] }],
  })
  servers.push(await startNexumServer({ port: 0, sessionService, interactionStore }))

  const response = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/interactions`, servers[0]!.url))
  const body = (await response.json()) as { data: readonly { requestID: string; status: string }[] }

  expect(response.status).toBe(200)
  expect(body.data).toEqual([
    expect.objectContaining({ requestID: "permission-001", status: "pending" }),
    expect.objectContaining({ requestID: "question-001", status: "recovery_required" }),
  ])
})
