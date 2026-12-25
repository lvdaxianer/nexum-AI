import { expect, test } from "bun:test"
import { createNexumToolSuccess } from "@nexum/protocol"
import { createCsvTools } from "../src/csv.ts"
import { createNexumToolRegistry, NexumToolRegistryError } from "../src/registry.ts"

const definition = {
  id: "test.echo",
  version: "1",
  groupID: "test",
  description: "Echo test input",
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
  safety: "readonly" as const,
  source: "local_function" as const,
}

const invocation = {
  invocationID: "invoke-1",
  toolID: definition.id,
  sessionID: "session-a",
  input: { value: "hello" },
}

test("registry starts empty and only exposes explicitly registered tools", async () => {
  const registry = createNexumToolRegistry({ sessionID: "session-a" })
  expect(registry.definitions()).toEqual([])
  const unavailable = await registry.execute(invocation)
  expect(unavailable.status === "failed" && unavailable.error.code).toBe("tool_unavailable")

  registry.registerTool({ definition, execute: () => createNexumToolSuccess({ echoed: "hello" }) })

  expect(registry.definitions().map((item) => item.id)).toEqual([definition.id])
  expect(await registry.execute(invocation)).toEqual({ status: "succeeded", output: { echoed: "hello" } })
})

test("registers a whole group without mutating another registry", () => {
  const first = createNexumToolRegistry()
  const second = createNexumToolRegistry()
  const group = createCsvTools()

  first.registerGroup(group)

  expect(first.definitions().map((item) => item.id)).toEqual(["csv_inspect", "csv_sample", "csv_query", "csv_aggregate"])
  expect(second.definitions()).toEqual([])
})

test("rejects duplicate tools and groups", () => {
  const registry = createNexumToolRegistry()
  const registration = { definition, execute: () => createNexumToolSuccess({}) }

  registry.registerTool(registration)
  expect(() => registry.registerTool(registration)).toThrow(NexumToolRegistryError)

  const group = createCsvTools()
  registry.registerGroup(group)
  expect(() => registry.registerGroup(group)).toThrow("tool group already registered")
})

test("keeps session and capability checks inside the registry boundary", async () => {
  const registry = createNexumToolRegistry({ sessionID: "session-a" })
  registry.registerTool({ definition, execute: () => createNexumToolSuccess({}), requiredCapabilities: ["attachments.read"] })

  const forbidden = await registry.execute({ ...invocation, sessionID: "session-b" })
  const unavailable = await registry.execute(invocation)
  expect(forbidden.status === "failed" && forbidden.error.code).toBe("tool_forbidden")
  expect(unavailable.status === "failed" && unavailable.error.code).toBe("tool_configuration")
})

test("inherits group capabilities and rejects a group safety downgrade", async () => {
  const registry = createNexumToolRegistry({ capabilities: ["csv.read"] })
  const groupedDefinition = { ...definition, id: "test.group.echo", groupID: "test.group" }
  registry.registerGroup({
    group: { id: "test.group", version: "1", name: "Test", description: "Test", safety: "readonly", requiredCapabilities: ["csv.read"], tools: [groupedDefinition] },
    tools: [{ definition: groupedDefinition, execute: () => createNexumToolSuccess({ ok: true }) }],
  })
  expect((await registry.execute({ ...invocation, toolID: groupedDefinition.id })).status).toBe("succeeded")

  const writeDefinition = { ...definition, id: "test.write", groupID: "unsafe.group", safety: "write" as const }
  expect(() => registry.registerGroup({
    group: { id: "unsafe.group", version: "1", name: "Unsafe", description: "Unsafe", safety: "readonly", tools: [writeDefinition] },
    tools: [{ definition: writeDefinition, execute: () => createNexumToolSuccess({}) }],
  })).toThrow("tool safety exceeds group safety")
})
