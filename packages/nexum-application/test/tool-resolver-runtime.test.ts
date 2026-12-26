import { expect, test } from "bun:test"
import type { NexumToolBinding, NexumToolResolver } from "@nexum/core"
import { createAttachmentToolResolver, createAttachmentTools } from "@nexum/function-calling"
import { createInMemorySessionToolBindingStore } from "@nexum/persistence"
import { createNexumSessionToolRuntime } from "../src/session-tool-runtime.ts"

function createRuntime(toolResolvers: readonly NexumToolResolver[]) {
  return createNexumSessionToolRuntime({
    registry: {
      async list() { return [] },
      async get() { return undefined },
      async register() { throw new Error("unused") },
      async refresh() {},
      async unregister() {},
      async remove() {},
    },
    store: createInMemorySessionToolBindingStore(),
    globalTool: { async execute() { return { ok: true, output: "global" } } },
    toolResolvers,
  })
}

function resolver(): NexumToolResolver {
  const binding: NexumToolBinding = {
    definition: { name: "csv.query", description: "query", parameters: {} },
    async execute() { return { ok: true, output: "queried" } },
  }
  return {
    resolverID: "csv",
    resolve: (context) => context.attachments.some((attachment) => attachment.extension === ".csv") ? [binding] : [],
  }
}

test("Session Tool Runtime resolves registered tools from normalized attachment context", async () => {
  const runtime = createRuntime([resolver()])

  const before = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })
  const after = await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions: [],
    toolContext: {
      attachments: [{
        attachmentID: "attachment-1",
        name: "sales.csv",
        extension: ".csv",
        mime: "text/csv",
        sizeBytes: 10,
        status: "ready",
      }],
    },
  })

  expect(before.definitions).toEqual([])
  expect(after.definitions.map((item) => item.name)).toEqual(["csv.query"])
  await expect(runtime.port.execute({ sessionID: "session-a", toolName: "csv.query", action: "csv.query", resource: "csv.query", input: {} })).resolves.toMatchObject({ ok: true, output: "queried" })
})

test("Host global built-in names are not overridden by Function Calling groups or resolvers", async () => {
  const attachmentPort = {
    list: async () => [],
    status: async () => undefined,
    search: async () => [],
    read: async ({ sessionID, attachmentID }: { sessionID: string; attachmentID: string }) => ({ attachmentID, offset: 0, content: "from fc", eof: true }),
  }
  const globalTool = {
    execute: async () => ({ ok: true, output: "from host builtin" }),
  }
  const runtime = createNexumSessionToolRuntime({
    registry: {
      async list() { return [] },
      async get() { return undefined },
      async register() { throw new Error("unused") },
      async refresh() {},
      async unregister() {},
      async remove() {},
    },
    store: createInMemorySessionToolBindingStore(),
    globalTool,
    toolResolvers: [createAttachmentToolResolver({ dataSource: attachmentPort })],
  })
  runtime.registerToolGroup("session-a", createAttachmentTools(attachmentPort))

  const globalDefinitions = [
    { name: "attachment_read", description: "host builtin attachment_read", parameters: { type: "object", properties: { attachmentID: { type: "string" }, path: { type: "string" } }, required: ["attachmentID", "path"] } },
  ]
  const readyAttachments = {
    attachments: [{ attachmentID: "a1", name: "notes.txt", extension: ".txt", mime: "text/plain", sizeBytes: 4, status: "ready" as const }],
  }
  const beforeReady = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions, toolContext: { attachments: [] } })
  const afterReady = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions, toolContext: readyAttachments })

  expect(afterReady.definitions.filter((item) => item.name === "attachment_read")).toEqual(globalDefinitions)
  expect(beforeReady.definitions.filter((item) => item.name === "attachment_read")).toEqual(globalDefinitions)
  expect(afterReady.definitions.map((item) => item.name)).toContain("attachment_list")
  await expect(runtime.port.execute({ sessionID: "session-a", toolName: "attachment_read", action: "read", resource: "a1", input: { attachmentID: "a1", path: "body" } })).resolves.toMatchObject({ ok: true, output: "from host builtin" })
})
