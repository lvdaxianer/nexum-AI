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

test("registers manifests and pins unknown capabilities for review", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-capability-manifest-api-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence: createMemoryPersistence() })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  const manifestURL = new URL("/api/experimental/nexum/capabilities/manifests", server.url)
  const registered = await fetch(manifestURL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ capabilityID: "mcp:test", kind: "mcp", name: "Test MCP", version: "1", source: "stdio:test", digest: "sha256:test", capabilities: ["tools"], declaredPermissions: ["network"] }),
  })
  expect(registered.status).toBe(200)
  const pin = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/capabilities/mcp:test`, server.url), { method: "POST" })
  expect((await pin.json()) as { data: { status: string; manifestDigest: string } }).toMatchObject({ data: { status: "review_required", manifestDigest: "sha256:test" } })
  await runtime.close()
})
