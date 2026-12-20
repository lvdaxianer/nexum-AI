import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createEmbeddedRuntime } from "@nexum/application"
import { createMemoryPersistence } from "@nexum/persistence-memory"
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
  const server = await startNexumServer({ port: 0, runtime })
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
  await runtime.close()
})
