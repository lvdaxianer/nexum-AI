import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { createFileAttachmentResourceStore } from "../src/attachment-resource.ts"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("accepts retried chunks and restores the upload manifest after reopening", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-attachment-resource-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root, maxChunkBytes: 4 })
  const source = new TextEncoder().encode("abcdefgh")
  const checksum = createHash("sha256").update(source).digest("hex")
  const created = await store.create({ sessionID: "session-a", name: "config.properties", mime: "text/plain", sizeBytes: source.byteLength })

  const first = await store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: 0, bytes: source.slice(0, 4) })
  const retry = await store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: 0, bytes: source.slice(0, 4) })
  await store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: 1, bytes: source.slice(4) })
  const completed = await store.complete({ sessionID: "session-a", attachmentID: created.attachmentID, checksum })
  const reopened = createFileAttachmentResourceStore({ root, maxChunkBytes: 4 })

  expect(first.receivedBytes).toBe(4)
  expect(retry.receivedBytes).toBe(4)
  expect(completed.status).toBe("parsing")
  expect(await reopened.get("session-a", created.attachmentID)).toMatchObject({
    attachmentID: created.attachmentID,
    status: "parsing",
    sizeBytes: source.byteLength,
  })
})

test("rejects conflicting retries, foreign sessions, and checksum mismatches", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-attachment-resource-errors-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root, maxChunkBytes: 4 })
  const created = await store.create({ sessionID: "session-a", name: "data.txt", mime: "text/plain", sizeBytes: 4 })

  await store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: 0, bytes: new TextEncoder().encode("good") })

  await expect(store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: 0, bytes: new TextEncoder().encode("bad!") })).rejects.toMatchObject({ code: "chunk_conflict" })
  await expect(store.get("session-b", created.attachmentID)).resolves.toBeUndefined()
  await expect(store.complete({ sessionID: "session-a", attachmentID: created.attachmentID, checksum: "0".repeat(64) })).rejects.toMatchObject({ code: "checksum_mismatch" })
})

test("rejects a resource larger than the configured limit before creating storage", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-attachment-resource-limit-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root, maxResourceBytes: 3 })

  await expect(store.create({ sessionID: "session-a", name: "large.txt", mime: "text/plain", sizeBytes: 4 })).rejects.toMatchObject({ code: "too_large" })
})

test("uses a 100 MiB default resource limit", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-attachment-resource-default-limit-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root })

  await expect(store.create({ sessionID: "session-a", name: "large.csv", mime: "text/csv", sizeBytes: 100 * 1024 * 1024 })).resolves.toMatchObject({
    sizeBytes: 100 * 1024 * 1024,
    status: "uploading",
  })
  await expect(store.create({ sessionID: "session-a", name: "too-large.csv", mime: "text/csv", sizeBytes: 100 * 1024 * 1024 + 1 })).rejects.toMatchObject({ code: "too_large" })
})

test("parses a completed resource and returns bounded lexical search and line reads", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-attachment-resource-index-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root, maxChunkBytes: 8 })
  const source = new TextEncoder().encode("server.port=8080\ndatabase.url=jdbc:test\nfeature.enabled=true")
  const created = await store.create({ sessionID: "session-a", name: "application.properties", mime: "text/plain", sizeBytes: source.byteLength })
  await store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: 0, bytes: source.slice(0, 8) })
  for (let offset = 8, index = 1; offset < source.byteLength; offset += 8, index += 1) {
    await store.putChunk({ sessionID: "session-a", attachmentID: created.attachmentID, chunkIndex: index, bytes: source.slice(offset, offset + 8) })
  }
  await store.complete({ sessionID: "session-a", attachmentID: created.attachmentID })
  const ready = await store.parse({ sessionID: "session-a", attachmentID: created.attachmentID })
  const search = await store.search({ sessionID: "session-a", attachmentID: created.attachmentID, query: "database url", limit: 2, maxChars: 100 })
  const read = await store.read({ sessionID: "session-a", attachmentID: created.attachmentID, path: "application.properties", startLine: 2, endLine: 2, maxChars: 100 })
  await writeFile(join(root, "session-a", "application.properties"), "host shadow must not be read")
  const shadowedRead = await store.read({ sessionID: "session-a", attachmentID: created.attachmentID, path: "application.properties", startLine: 2, endLine: 2, maxChars: 100 })

  expect(ready.status).toBe("ready")
  expect(ready.entryCount).toBe(1)
  expect(search[0]?.content).toContain("database.url")
  expect(search.length).toBeLessThanOrEqual(2)
  expect(read.content).toBe("database.url=jdbc:test")
  expect(shadowedRead.content).toBe("database.url=jdbc:test")
  expect(read.startLine).toBe(2)
})

test("lists resources belonging to one Session", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-attachment-resource-list-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root })
  const first = await store.create({ sessionID: "session-a", name: "first.txt", mime: "text/plain", sizeBytes: 0 })
  const second = await store.create({ sessionID: "session-a", name: "second.txt", mime: "text/plain", sizeBytes: 0 })
  await store.create({ sessionID: "session-b", name: "other.txt", mime: "text/plain", sizeBytes: 0 })

  expect((await store.list("session-a")).map((resource) => resource.attachmentID)).toEqual([first.attachmentID, second.attachmentID].sort())
  expect((await store.list("session-b")).map((resource) => resource.name)).toEqual(["other.txt"])
})
