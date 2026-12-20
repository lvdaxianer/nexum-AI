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

test("replays a durable execution journal through the experimental API", async () => {
  const persistence = createMemoryPersistence()
  const runtime = createEmbeddedRuntime({ persistence })
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-journal-api-"))
  directories.push(directory)
  const session = await runtime.sessionService.create({ directory })
  await persistence.executionJournal!.append({
    sessionID: session.sessionID,
    executionID: "execution-api",
    type: "execution.completed",
    data: { source: "test" },
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const response = await fetch(new URL(
    `/api/experimental/nexum/session/${session.sessionID}/executions/execution-api/journal`,
    server.url,
  ))
  const body = (await response.json()) as { data: { executionID: string; entries: readonly { type: string }[] } }

  expect(response.status).toBe(200)
  expect(body.data).toMatchObject({ executionID: "execution-api", entries: [{ type: "execution.completed" }] })
  await runtime.close()
})
