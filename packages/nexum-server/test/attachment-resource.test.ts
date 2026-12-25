import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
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
