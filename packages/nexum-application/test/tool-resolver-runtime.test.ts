import { expect, test } from "bun:test"
import type { NexumToolBinding, NexumToolResolver } from "@nexum/core"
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
