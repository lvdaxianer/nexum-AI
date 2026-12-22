import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createEmbeddedRuntime } from "@nexum/application"
import { createMemoryPersistence } from "@nexum/persistence-memory"
import { createInMemoryGoalStore } from "../../nexum-persistence/src/goal-store.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const directories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("manages Goal lifecycle independently from goalMode", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-api-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence: createMemoryPersistence() })
  const session = await runtime.sessionService.create({ directory, goalMode: false })
  const server = await startNexumServer({ port: 0, runtime, goalStore: runtime.goalStore ?? createInMemoryGoalStore() })
  servers.push(server)
  const base = `/api/experimental/nexum/session/${session.sessionID}/goals`

  const createdResponse = await fetch(new URL(base, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ objective: "Ship feature", successCriteria: ["tests pass"] }),
  })
  const created = (await createdResponse.json()) as { data: { goalID: string; status: string } }
  expect(createdResponse.status).toBe(200)
  expect(created.data.status).toBe("created")
  const state = await runtime.sessionService.get(session.sessionID)
  expect(state?.goalMode).toBe(false)

  const resumedResponse = await fetch(new URL(`${base}/${created.data.goalID}/resume`, server.url), { method: "POST", body: "{}" })
  expect((await resumedResponse.json()) as { data: { status: string; executionID?: string } }).toMatchObject({ data: { status: "active", executionID: expect.any(String) } })
  const failedVerification = await fetch(new URL(`${base}/${created.data.goalID}/verify`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ passed: false, summary: "tests failed" }),
  })
  expect((await failedVerification.json()) as { data: { status: string; verification: { status: string } } }).toMatchObject({ data: { status: "blocked", verification: { status: "failed" } } })

  const completed = await fetch(new URL(`${base}/${created.data.goalID}/verify`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ passed: true, summary: "tests pass", evidence: ["bun test"] }),
  })
  expect((await completed.json()) as { data: { status: string } }).toMatchObject({ data: { status: "completed" } })
  const snapshotResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const snapshot = (await snapshotResponse.json()) as { data: { goals?: readonly { goalID: string; status: string }[] } }
  expect(snapshot.data.goals).toHaveLength(1)
  expect(snapshot.data.goals?.[0]).toMatchObject({ goalID: created.data.goalID, status: "completed" })
  await runtime.close()
})

test("supports safe Goal pause, resume, replace, and idempotent cancel", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-controls-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence: createMemoryPersistence() })
  const session = await runtime.sessionService.create({ directory, goalMode: true })
  const server = await startNexumServer({ port: 0, runtime, goalStore: runtime.goalStore ?? createInMemoryGoalStore() })
  servers.push(server)
  const base = `/api/experimental/nexum/session/${session.sessionID}/goals`
  const createdResponse = await fetch(new URL(base, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ objective: "initial", successCriteria: ["initial evidence"] }),
  })
  const created = (await createdResponse.json()) as { data: { goalID: string } }
  const resumed = await fetch(new URL(`${base}/${created.data.goalID}/resume`, server.url), { method: "POST", body: "{}" })
  expect((await resumed.json()) as { data: { status: string } }).toMatchObject({ data: { status: "active" } })
  const paused = await fetch(new URL(`${base}/${created.data.goalID}/pause`, server.url), { method: "POST" })
  expect((await paused.json()) as { data: { status: string } }).toMatchObject({ data: { status: "paused" } })
  const replaced = await fetch(new URL(`${base}/${created.data.goalID}/replace`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ objective: "replaced", successCriteria: ["replacement evidence"] }),
  })
  expect((await replaced.json()) as { data: { objective: string; status: string } }).toMatchObject({ data: { objective: "replaced", status: "created" } })
  const resumedWithIdentity = await fetch(new URL(`${base}/${created.data.goalID}/resume`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ executionID: "goal-execution-001" }),
  })
  expect((await resumedWithIdentity.json()) as { data: { executionID: string; status: string } }).toMatchObject({ data: { executionID: "goal-execution-001", status: "active" } })
  const cancelled = await fetch(new URL(`${base}/${created.data.goalID}/cancel`, server.url), { method: "POST" })
  expect((await cancelled.json()) as { data: { status: string } }).toMatchObject({ data: { status: "cancelled" } })
  const cancelledAgain = await fetch(new URL(`${base}/${created.data.goalID}/cancel`, server.url), { method: "POST" })
  expect((await cancelledAgain.json()) as { data: { status: string } }).toMatchObject({ data: { status: "cancelled" } })
  await runtime.close()
})

test("replays duplicate Goal control requests without applying the transition twice", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-idempotency-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence: createMemoryPersistence() })
  const session = await runtime.sessionService.create({ directory, goalMode: true })
  const server = await startNexumServer({ port: 0, runtime, goalStore: runtime.goalStore ?? createInMemoryGoalStore() })
  servers.push(server)
  const base = `/api/experimental/nexum/session/${session.sessionID}/goals`
  const created = (await (await fetch(new URL(base, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ objective: "idempotent", successCriteria: ["same result"] }),
  })).json()) as { data: { goalID: string } }
  const input = { method: "POST", headers: { "content-type": "application/json", "Idempotency-Key": "goal-resume-001" }, body: "{}" }
  const first = await fetch(new URL(`${base}/${created.data.goalID}/resume`, server.url), input)
  const firstBody = (await first.json()) as { data: { executionID: string; status: string } }
  const replay = await fetch(new URL(`${base}/${created.data.goalID}/resume`, server.url), { ...input, body: "{}" })
  const replayBody = (await replay.json()) as { data: { executionID: string; status: string; idempotent?: boolean } }

  expect(first.status).toBe(200)
  expect(replay.status).toBe(200)
  expect(replayBody.data).toMatchObject({ executionID: firstBody.data.executionID, status: "active", idempotent: true })

  await runtime.close()
})
