import { afterEach, expect, test } from "bun:test"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("returns default unified attachment limits", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/api/experimental/nexum/attachment-limits", server.url))
  const body = (await response.json()) as { data: Record<string, number> }

  expect(response.status).toBe(200)
  expect(body.data).toEqual({
    maxFileBytes: 100 * 1024 * 1024,
    maxBatchBytes: 256 * 1024 * 1024,
    maxAttachments: 10,
    maxInlineImageBytes: 20 * 1024 * 1024,
  })
})

test("returns configured attachment limits and keeps the legacy resource option compatible", async () => {
  const server = await startNexumServer({ port: 0, attachmentMaxResourceBytes: 32 * 1024 * 1024, attachmentMaxBatchBytes: 64 * 1024 * 1024 })
  servers.push(server)

  const response = await fetch(new URL("/api/experimental/nexum/attachment-limits", server.url))
  const body = (await response.json()) as { data: Record<string, number> }

  expect(response.status).toBe(200)
  expect(body.data).toMatchObject({ maxFileBytes: 32 * 1024 * 1024, maxBatchBytes: 64 * 1024 * 1024 })
})

test("rejects invalid attachment limit configuration before starting", async () => {
  await expect(startNexumServer({ port: 0, attachmentMaxFileBytes: 0 })).rejects.toThrow("attachmentMaxFileBytes")
  await expect(startNexumServer({ port: 0, attachmentMaxBatchBytes: 1.5 })).rejects.toThrow("attachmentMaxBatchBytes")
})
