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
  let status: Response | undefined
  let resourceStatus = "parsing"
  for (let attempt = 0; attempt < 20 && resourceStatus === "parsing"; attempt += 1) {
    await Bun.sleep(5)
    status = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}`, server.url))
    resourceStatus = ((await status.json()) as { data: { status: string } }).data.status
  }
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
  expect(status?.status).toBe(200)
  expect(resourceStatus).toBe("ready")
  expect(foreign.status).toBe(404)
  expect(promptNotReady.status).toBe(200)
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

test("parses, searches, and reads a completed attachment without crossing sessions", async () => {
  const projectDirectory = await mkdtemp(join(tmpdir(), "nexum-attachment-api-search-project-"))
  const attachmentRoot = await mkdtemp(join(tmpdir(), "nexum-attachment-api-search-root-"))
  temporaryDirectories.push(projectDirectory, attachmentRoot)
  const server = await startNexumServer({ port: 0, attachmentRoot })
  servers.push(server)
  const createSession = async () => {
    const response = await fetch(new URL("/api/nexum/session", server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ directory: projectDirectory }),
    })
    return (await response.json()) as { data: { id: string } }
  }
  const session = await createSession()
  const foreignSession = await createSession()
  const payload = new TextEncoder().encode("server.port=8080\ndatabase.url=jdbc:test\nfeature.enabled=true")
  const createResponse = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "application.properties", mime: "text/plain", sizeBytes: payload.byteLength }),
  })
  const created = (await createResponse.json()) as { data: { attachmentID: string } }
  await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/chunks/0`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: payload,
  })
  await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/complete`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  })

  let status = "parsing"
  for (let attempt = 0; attempt < 20 && status === "parsing"; attempt += 1) {
    await Bun.sleep(5)
    const response = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}`, server.url))
    status = ((await response.json()) as { data: { status: string } }).data.status
  }

  const search = await fetch(new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/search`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "database.url", limit: 2 }),
  })
  const searchBody = (await search.json()) as { data: Array<{ path: string; content: string }> }
  const readURL = new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/read`, server.url)
  readURL.searchParams.set("path", "application.properties")
  readURL.searchParams.set("startLine", "2")
  readURL.searchParams.set("endLine", "2")
  const read = await fetch(readURL)
  const readBody = (await read.json()) as { data: { content: string; startLine: number } }
  const foreignSearch = await fetch(new URL(`/api/experimental/nexum/session/${foreignSession.data.id}/attachments/${created.data.attachmentID}/search`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "database" }),
  })
  const unsafeReadURL = new URL(`/api/experimental/nexum/session/${session.data.id}/attachments/${created.data.attachmentID}/read`, server.url)
  unsafeReadURL.searchParams.set("path", "../application.properties")
  const unsafeRead = await fetch(unsafeReadURL)

  expect(status).toBe("ready")
  expect(search.status).toBe(200)
  expect(searchBody.data[0]).toMatchObject({ path: "application.properties" })
  expect(searchBody.data[0]?.content).toContain("database.url")
  expect(read.status).toBe(200)
  expect(readBody.data).toMatchObject({ content: "database.url=jdbc:test", startLine: 2 })
  expect(foreignSearch.status).toBe(404)
  expect(unsafeRead.status).toBe(400)
})
