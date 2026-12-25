import { expect, test } from "bun:test"
import { createNexumToolSuccess, type NexumToolDefinition } from "@nexum/protocol"
import { createInMemorySessionToolBindingStore } from "@nexum/persistence"
import { createNexumSessionToolRuntime } from "../src/session-tool-runtime.ts"

const definition: NexumToolDefinition = {
  id: "test.echo",
  version: "1",
  groupID: "test",
  description: "Echo a value",
  inputSchema: { type: "object", required: ["value"] },
  outputSchema: { type: "object", required: ["echo"] },
  safety: "readonly",
  source: "local_function",
}

function createRuntime() {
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
  })
}

test("explicit Function Calling registration is session-scoped and absent by default", async () => {
  const runtime = createRuntime()

  const before = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })
  expect(before.definitions).toEqual([])

  runtime.registerTool("session-a", {
    definition,
    execute: (invocation) => createNexumToolSuccess({ echo: invocation.input.value ?? null }),
  })

  const catalogA = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })
  const catalogB = await runtime.resolveCatalog({ sessionID: "session-b", globalDefinitions: [] })
  expect(catalogA.definitions.map((item) => item.name)).toEqual(["test.echo"])
  expect(catalogB.definitions).toEqual([])

  await expect(runtime.port.execute({ sessionID: "session-a", toolName: "test.echo", action: "test.echo", resource: "test.echo", input: { value: "hello" } })).resolves.toMatchObject({ ok: true, output: '{"echo":"hello"}' })
  await expect(runtime.port.execute({ sessionID: "session-b", toolName: "test.echo", action: "test.echo", resource: "test.echo", input: { value: "hello" } })).resolves.toMatchObject({ ok: false })
})

test("explicit workflow catalog can select one injected tool", async () => {
  const runtime = createRuntime()
  runtime.registerTool("session-a", { definition, execute: () => createNexumToolSuccess({ echo: "selected" }) })

  const catalog = await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions: [],
    catalog: { version: "workflow-v1", mode: "explicit", definitions: [{ name: "test.echo", description: definition.description, parameters: {} }] },
  })

  expect(catalog.definitions.map((item) => item.name)).toEqual(["test.echo"])
})
