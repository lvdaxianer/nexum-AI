import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("uploads a session attachment outside the prompt JSON body", async () => {
  const projectDirectory = await mkdtemp(join(tmpdir(), "nexum-attachment-api-project-"))
  const attachmentRoot = await mkdtemp(join(tmpdir(), "nexum-attachment-api-root-"))
  temporaryDirectories.push(projectDirectory, attachmentRoot)
  const server = await startNexumServer({ port: 0, attachmentRoot, attachmentMaxChunkBytes: 4 })
  servers.push(server)
  const sessionResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: projectDirectory }),
  })
  const session = (await sessionResponse.json()) as { data: { id: string } }
  const payload = new TextEncoder().encode("abcdefgh")
  const checksum = createHash("sha256").update(payload).digest("hex")
  const createResponse = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "attachment-create-1" },
    body: JSON.stringify({ name: "application-dev.properties", mime: "text/plain", sizeBytes: payload.byteLength }),
  })
  const created = (await createResponse.json()) as { data: { attachmentID: string; status: string } }
  const replayCreateResponse = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "attachment-create-1" },
    body: JSON.stringify({ name: "application-dev.properties", mime: "text/plain", sizeBytes: payload.byteLength }),
  })
  const replayCreated = (await replayCreateResponse.json()) as { data: { attachmentID: string } }
  const chunkURL = (index: number) => new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/chunks/${index}`, server.url)

  const first = await fetch(chunkURL(0), { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: payload.slice(0, 4) })
  const retry = await fetch(chunkURL(0), { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: payload.slice(0, 4) })
  const second = await fetch(chunkURL(1), { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: payload.slice(4) })
  const complete = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/complete`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sha256: checksum }),
  })
  const status = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}`, server.url))
  const foreign = await fetch(new URL(`/api/experimental/nexum/session/foreign/attachments/${created.data.attachmentID}`, server.url))
  const promptNotReady = await fetch(new URL(`/api/nexum/session/${session.data.id}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "读取配置", attachmentResources: [{ attachmentID: created.data.attachmentID }] }),
  })

  expect(sessionResponse.status).toBe(200)
  expect(createResponse.status).toBe(201)
  expect(replayCreateResponse.status).toBe(201)
  expect(replayCreated.data.attachmentID).toBe(created.data.attachmentID)
  expect(created.data).toMatchObject({ status: "uploading" })
  expect(first.status).toBe(200)
  expect(retry.status).toBe(200)
  expect(second.status).toBe(200)
  expect(complete.status).toBe(200)
  expect(status.status).toBe(200)
  expect((await status.json()) as { data: { status: string } }).toMatchObject({ data: { status: "parsing" } })
  expect(foreign.status).toBe(404)
  expect(promptNotReady.status).toBe(409)
  expect((await promptNotReady.json()) as { errorCode: string }).toMatchObject({ errorCode: "NEXUM_ATTACHMENT_RESOURCE_NOT_READY" })
})

test("rejects an attachment resource over the configured server limit", async () => {
  const projectDirectory = await mkdtemp(join(tmpdir(), "nexum-attachment-api-limit-project-"))
  const attachmentRoot = await mkdtemp(join(tmpdir(), "nexum-attachment-api-limit-root-"))
  temporaryDirectories.push(projectDirectory, attachmentRoot)
  const server = await startNexumServer({ port: 0, attachmentRoot, attachmentMaxResourceBytes: 3 })
  servers.push(server)
  const sessionResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: projectDirectory }),
  })
  const session = (await sessionResponse.json()) as { data: { id: string } }

  const response = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "large.txt", mime: "text/plain", sizeBytes: 4 }),
  })
  const body = (await response.json()) as { errorCode: string; traceId: string }

  expect(response.status).toBe(413)
  expect(body.errorCode).toBe("NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE")
  expect(body.traceId).toBeString()
})
