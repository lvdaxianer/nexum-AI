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
  const events = await runtime.eventHub.replay(session.sessionID)
  expect(events.some((event) => event.type === "capability.activation" && event.data?.capabilityID === "mcp:test" && event.data.activationStatus === "review_required")).toBe(true)
  await runtime.close()
})

test("rejects incomplete capability manifests instead of silently activating them", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-capability-manifest-invalid-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence: createMemoryPersistence() })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  const response = await fetch(new URL("/api/experimental/nexum/capabilities/manifests", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ capabilityID: "skill:invalid", kind: "skill", name: "", version: "1", source: "local", digest: "sha256:test", capabilities: ["tools", 1], declaredPermissions: ["shell"] }),
  })
  expect(response.status).toBe(400)
  await runtime.close()
})

test("marks a Session pin for review after the manifest digest changes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-capability-manifest-digest-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence: createMemoryPersistence() })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  const manifestURL = new URL("/api/experimental/nexum/capabilities/manifests", server.url)
  const register = (digest: string) => fetch(manifestURL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ capabilityID: "plugin:changed", kind: "plugin", name: "Changed", version: "1", source: "registry", digest, capabilities: ["hooks"], declaredPermissions: [], trust: "verified", status: "ready" }),
  })
  await register("sha256:one")
  const pinned = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/capabilities/plugin:changed`, server.url), { method: "POST" })
  expect((await pinned.json()) as { data: { status: string } }).toMatchObject({ data: { status: "active" } })
  await register("sha256:two")
  const pins = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/capabilities`, server.url))
  expect((await pins.json()) as { data: readonly { manifestDigest: string; status: string }[] }).toMatchObject({ data: [{ manifestDigest: "sha256:one", status: "review_required" }] })
  const state = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  expect((await state.json()) as { data: { capabilityPins?: readonly { status: string }[] } }).toMatchObject({ data: { capabilityPins: [{ status: "review_required" }] } })
  await runtime.close()
})
