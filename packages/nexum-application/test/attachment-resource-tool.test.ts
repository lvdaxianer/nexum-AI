import { expect, test } from "bun:test"
import { createNexumToolRegistry } from "../src/local-tools.ts"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { normalizeNexumToolRequest, type NexumAttachmentResourcePort } from "@nexum/core"

test("exposes bounded attachment search and read as controlled Session tools", async () => {
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: process.cwd() })
  const calls: string[] = []
  const attachmentResources: NexumAttachmentResourcePort = {
    async search(input) {
      calls.push(`${input.sessionID}:${input.attachmentID}:${input.query}:${input.maxChars}`)
      return [{ attachmentID: input.attachmentID, path: "config/application.properties", content: "database.url=jdbc:test", score: 1 }]
    },
    async read(input) {
      calls.push(`${input.sessionID}:${input.attachmentID}:${input.path}:${input.maxChars}`)
      return { attachmentID: input.attachmentID, path: input.path, content: "server.port=8080" }
    },
  }
  const registry = createNexumToolRegistry({ sessions, attachmentResources })

  expect(registry.names).toEqual(expect.arrayContaining(["attachment_search", "attachment_read"]))
  await expect(registry.port.execute(normalizeNexumToolRequest(session.sessionID, "attachment_search", {
    attachmentID: "att_test",
    query: "database",
    limit: 99,
    maxChars: 99_999,
  }))).resolves.toMatchObject({ ok: true, output: expect.stringContaining("database.url") })
  await expect(registry.port.execute(normalizeNexumToolRequest(session.sessionID, "attachment_read", {
    attachmentID: "att_test",
    path: "config/application.properties",
    maxChars: 99_999,
  }))).resolves.toMatchObject({ ok: true, output: expect.stringContaining("server.port") })
  expect(calls).toEqual([
    `${session.sessionID}:att_test:database:16384`,
    `${session.sessionID}:att_test:config/application.properties:32768`,
  ])
})
