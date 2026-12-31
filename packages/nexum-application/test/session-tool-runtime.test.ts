import { expect, test } from "bun:test"
import type {
  EventSink,
  ModelToolDefinition,
  NexumSkillRegistry,
  NexumSkillToolProvider,
  RuntimeEvent,
  ToolPort,
} from "@nexum/core"
import { createInMemorySessionSkillBindingStore, createInMemorySessionToolBindingStore } from "@nexum/persistence"
import { createNexumSessionToolRuntime } from "../src/session-tool-runtime.ts"

function registryFor(skillID: string, declarations: readonly { readonly providerID: string; readonly names: readonly string[] }[]): NexumSkillRegistry {
  return {
    async list() {
      return [{
        id: skillID,
        name: skillID,
        description: "test",
        digest: `digest-${declarations.flatMap((declaration) => declaration.names).join("-")}`,
        fileCount: 1,
        files: ["SKILL.md"],
        status: "ready" as const,
        diagnostics: [],
        toolDeclarations: declarations,
      }]
    },
    async get() { return undefined },
    async register() { throw new Error("unused") },
    async refresh() {},
    async unregister() {},
    async remove() {},
  }
}

function providerFor(calls: string[]): NexumSkillToolProvider {
  return {
    providerID: "dix",
    async load(input) {
      calls.push(`${input.sessionID}:${input.skillID}:${input.names.join(",")}`)
      return input.names.map((name) => ({
        definition: { name, description: `Tool ${name}`, parameters: { type: "object" } },
        async execute() { return { ok: true, output: name } },
      }))
    },
  }
}

test("does not load a Skill Tool Provider until catalog resolution", async () => {
  const calls: string[] = []
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", [{ providerID: "dix", names: ["dx_create_dip"] }]),
    store: createInMemorySessionToolBindingStore(),
    providers: [providerFor(calls)],
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })

  expect(calls).toEqual([])
  await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [], activations: [{
    skillID: "dip",
    skillDigest: "digest-dx_create_dip",
    declarations: [{ providerID: "dix", names: ["dx_create_dip"] }],
  }] })
  expect(calls).toEqual(["session-a:dip:dx_create_dip"])
})

test("merges global and Session Tools with Session precedence and isolation", async () => {
  const calls: string[] = []
  const globalCalls: string[] = []
  const globalTool: ToolPort = { async execute(request) { globalCalls.push(`${request.sessionID}:${request.toolName}`); return { ok: true, output: "global" } } }
  const globalDefinitions: ModelToolDefinition[] = [{ name: "shared", description: "global", parameters: {} }]
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", [{ providerID: "dix", names: ["shared", "session_tool"] }]),
    store: createInMemorySessionToolBindingStore(),
    providers: [providerFor(calls)],
    globalTool,
  })

  const catalogA = await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions,
    activations: [{ skillID: "dip", skillDigest: "digest-shared-session_tool", declarations: [{ providerID: "dix", names: ["shared", "session_tool"] }] }],
  })
  const catalogB = await runtime.resolveCatalog({ sessionID: "session-b", globalDefinitions })

  expect(catalogA.definitions.map((definition) => definition.name)).toEqual(["shared", "session_tool"])
  expect(catalogB.definitions.map((definition) => definition.name)).toEqual(["shared"])
  await expect(runtime.port.execute({ sessionID: "session-a", toolName: "shared", action: "shared", resource: "shared", input: {} })).resolves.toMatchObject({ output: "shared" })
  await expect(runtime.port.execute({ sessionID: "session-a", toolName: "session_tool", action: "session_tool", resource: "session_tool", input: {} })).resolves.toMatchObject({ output: "session_tool" })
  await expect(runtime.port.execute({ sessionID: "session-b", toolName: "session_tool", action: "session_tool", resource: "session_tool", input: {} })).resolves.toMatchObject({ ok: false })
  expect(globalCalls).toEqual([])
})

test("Session Tool Catalog 对重复全局定义保持稳定的首次定义", async () => {
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", []),
    store: createInMemorySessionToolBindingStore(),
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })

  const catalog = await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions: [
      { name: "browser_snapshot", description: "first", parameters: {} },
      { name: "browser_snapshot", description: "duplicate", parameters: {} },
    ],
  })

  expect(catalog.definitions).toEqual([{ name: "browser_snapshot", description: "first", parameters: {} }])
})

test("preserves built-in orchestration tools when a workflow catalog is explicit", async () => {
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", []),
    store: createInMemorySessionToolBindingStore(),
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })
  const catalog = await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions: [
      { name: "read", description: "read", parameters: {} },
      { name: "subagent", description: "subagent", parameters: {} },
      { name: "subagent_fork", description: "fork", parameters: {} },
      { name: "subagent_collect", description: "collect", parameters: {} },
    ],
    catalog: {
      version: "workflow-v1",
      mode: "explicit",
      definitions: [{ name: "read", description: "read", parameters: {} }],
    },
  })

  expect(catalog.definitions.map((definition) => definition.name)).toEqual(["read", "subagent", "subagent_fork", "subagent_collect"])
})

test("reconciles added and removed Skill Tools before the next catalog", async () => {
  let declarations = [{ providerID: "dix", names: ["A", "B", "C"] }]
  const store = createInMemorySessionToolBindingStore()
  const calls: string[] = []
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", declarations),
    store,
    providers: [providerFor(calls)],
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })
  const activation = () => ({ skillID: "dip", skillDigest: `digest-${declarations[0]!.names.join("-")}`, declarations })

  await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [], activations: [activation()] })
  declarations = [{ providerID: "dix", names: ["A", "D"] }]
  const next = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [], activations: [activation()] })

  expect(next.definitions.map((definition) => definition.name)).toEqual(["A", "D"])
  expect(await store.list("session-a")).toMatchObject([{ names: ["A", "D"], revision: 2 }])
  await expect(runtime.port.execute({ sessionID: "session-a", toolName: "B", action: "B", resource: "B", input: {} })).resolves.toMatchObject({ ok: false })
})

test("does not restore lazy Tools after the owning Session Skill is disabled", async () => {
  const toolStore = createInMemorySessionToolBindingStore()
  const skillStore = createInMemorySessionSkillBindingStore()
  await skillStore.replace("session-a", [{
    sessionID: "session-a",
    skillID: "dip",
    skillDigest: "digest-safe",
    status: "unavailable",
    updatedAt: "2026-12-12T00:00:00.000Z",
  }])
  await toolStore.replace("session-a", [{
    sessionID: "session-a",
    skillID: "dip",
    providerID: "dix",
    names: ["session_tool"],
    skillDigest: "digest-safe",
    revision: 1,
    status: "active",
    updatedAt: "2026-12-12T00:00:00.000Z",
  }])
  const calls: string[] = []
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", [{ providerID: "dix", names: ["session_tool"] }]),
    store: toolStore,
    sessionSkills: skillStore,
    providers: [providerFor(calls)],
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })

  const catalog = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })

  expect(catalog.definitions).toEqual([])
  expect(await toolStore.list("session-a")).toEqual([])
  expect(calls).toEqual([])
})

test("publishes safe Session Tool lifecycle events", async () => {
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const eventSink: EventSink = { async publish(event) { events.push({ type: event.type, data: event.data }) } }
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", [{ providerID: "missing-provider", names: ["safe_tool"] }]),
    store: createInMemorySessionToolBindingStore(),
    globalTool: { async execute() { return { ok: true, output: "global" } } },
    events: eventSink,
  })

  await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions: [],
    activations: [{ skillID: "dip", skillDigest: "digest-safe", declarations: [{ providerID: "missing-provider", names: ["safe_tool"] }] }],
  })

  expect(events.map((event) => event.type)).toEqual(["skill.tools.failed", "skill.tools.catalog.resolved"])
  expect(JSON.stringify(events)).not.toContain("credential")
  expect(JSON.stringify(events)).not.toContain("connection")
})

test("converts a Provider execution exception into a stable failed ToolResult", async () => {
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", [{ providerID: "dix", names: ["failing_tool"] }]),
    store: createInMemorySessionToolBindingStore(),
    providers: [{
      providerID: "dix",
      async load() {
        return [{
          definition: { name: "failing_tool", description: "failing", parameters: {} },
          async execute() { throw new Error("credential=must-not-leak") },
        }]
      },
    }],
    globalTool: { async execute() { return { ok: true, output: "global" } } },
    events: { async publish(event) { events.push(event) } },
  })

  await runtime.resolveCatalog({
    sessionID: "session-a",
    globalDefinitions: [],
    activations: [{ skillID: "dip", skillDigest: "digest-failing", declarations: [{ providerID: "dix", names: ["failing_tool"] }] }],
  })
  const result = await runtime.port.execute({ sessionID: "session-a", toolName: "failing_tool", action: "failing_tool", resource: "failing_tool", input: {} })

  expect(result).toMatchObject({ ok: false, errorCode: "tool_failed", status: "failed", error: { code: "NEXUM_TOOL_ERROR", type: "tool" } })
  expect(JSON.stringify(result.error)).not.toContain("credential")
  expect(JSON.stringify(events)).not.toContain("credential")
})

test("DIX-only catalog does not expose or execute Host Tools", async () => {
  const globalCalls: string[] = []
  const events: RuntimeEvent[] = []
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", []),
    store: createInMemorySessionToolBindingStore(),
    globalTool: {
      async execute(request) {
        globalCalls.push(request.toolName)
        return { ok: true, output: "host" }
      },
    },
    events: { async publish(event) { events.push(event) } },
  })
  const catalog = await runtime.resolveCatalog({
    sessionID: "session-dix",
    globalDefinitions: [{ name: "shell", description: "host shell", parameters: {} }],
    requestId: "request-dix",
    catalog: {
      version: "dix-v1",
      mode: "dix-only",
      definitions: [
        { name: "dx_create_dip", description: "DIX", parameters: {} },
        { name: "shell", description: "forbidden host tool", parameters: {} },
      ],
      workflowId: "workflow-dix",
      traceId: "trace-dix",
    },
  })

  expect(catalog.definitions.map((definition) => definition.name)).toEqual(["dx_create_dip"])
  await expect(runtime.port.execute({ sessionID: "session-dix", toolName: "shell", action: "shell", resource: "shell", input: {} })).resolves.toMatchObject({ ok: false })
  expect(globalCalls).toEqual([])
  expect(events).toContainEqual(expect.objectContaining({
    type: "skill.tools.catalog.resolved",
    data: expect.objectContaining({ version: "dix-v1", toolIDs: ["dx_create_dip"], workflowId: "workflow-dix", traceId: "trace-dix" }),
    requestId: "request-dix",
    traceId: "trace-dix",
    workflowId: "workflow-dix",
  }))
})

test("forks Tool binding metadata without copying executable bindings", async () => {
  const store = createInMemorySessionToolBindingStore()
  const calls: string[] = []
  await store.replace("session-a", [{
    sessionID: "session-a",
    skillID: "dip",
    providerID: "dix",
    names: ["shared"],
    skillDigest: "digest-shared",
    revision: 1,
    status: "active",
    updatedAt: "2026-12-12T00:00:00.000Z",
  }])
  const runtime = createNexumSessionToolRuntime({
    registry: registryFor("dip", []),
    store,
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })

  await runtime.fork("session-a", "session-b")

  expect(await store.list("session-b")).toMatchObject([{ sessionID: "session-b", skillID: "dip" }])
  expect(calls).toEqual([])
})
