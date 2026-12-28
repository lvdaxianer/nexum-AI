import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createEmbeddedRuntime, createNexumPluginModelPort, createNexumPluginRegistry, createNexumPluginRuntime } from "../src/index.ts"
import { createNexumSessionService } from "@nexum/core"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"
import type { ModelPort, NexumPluginHookEvent, NexumPluginManifest, PermissionPort, ToolRequest } from "@nexum/core"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

const manifest: NexumPluginManifest = {
  id: "crm",
  version: "1.0.0",
  description: "处理客户和订单问题",
  routing: { intents: ["order"], examples: ["查询订单"], keywords: ["订单"] },
  exports: [{ id: "order.query", kind: "function", description: "查询订单" }],
  permissions: ["order.read"],
}

test("mounts a plugin only in the requesting session and unmounts its capabilities", async () => {
  const fixture = await createMountFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })

  await expect(runtime.listActive("session-2")).resolves.toEqual([])
  await runtime.activate({ sessionID: "session-1", pluginID: "crm", source: "explicit" })
  await expect(runtime.listActive("session-1")).resolves.toMatchObject([
    { pluginID: "crm", capabilities: ["order.query"] },
  ])
  await expect(runtime.listActive("session-2")).resolves.toEqual([])
  await runtime.deactivate({ sessionID: "session-1", pluginID: "crm" })
  await expect(runtime.listActive("session-1")).resolves.toEqual([])
  await expect(Bun.file(fixture.marker).text()).resolves.toBe(
    "mounted:session-1\nunmounted:session-1\n",
  )
})

test("does not keep a failed mount in the active scope", async () => {
  const fixture = await createMountFixture("throw new Error(\"mount failed\")")
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })

  await expect(
    runtime.activate({ sessionID: "session-1", pluginID: "crm", source: "automatic" }),
  ).rejects.toMatchObject({ code: "plugin_mount_failed", pluginID: "crm" })
  await expect(runtime.listActive("session-1")).resolves.toEqual([])
  await expect(runtime.listDiagnostics()).resolves.toMatchObject([
    { code: "plugin_mount_failed", pluginID: "crm" },
  ])
})

test("closes mounted plugins with the embedded runtime", async () => {
  const fixture = await createMountFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const pluginRuntime = createNexumPluginRuntime({ registry, permission: { evaluate: async () => "allow" } })
  const runtime = createEmbeddedRuntime({ pluginRegistry: registry, pluginRuntime })

  await runtime.pluginInvocation.resolve({ sessionID: "session-1", text: "@crm 查询订单" })
  await runtime.close()

  await expect(runtime.pluginRuntime.listActive("session-1")).resolves.toEqual([])
  await expect(Bun.file(fixture.marker).text()).resolves.toBe(
    "mounted:session-1\nunmounted:session-1\n",
  )
})

test("routes a unique natural-language request through the same activation port", async () => {
  const fixture = await createMountFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const pluginRuntime = createNexumPluginRuntime({ registry, permission: { evaluate: async () => "allow" } })
  const runtime = createEmbeddedRuntime({ pluginRegistry: registry, pluginRuntime })

  await expect(runtime.pluginInvocation.resolve({ sessionID: "session-1", text: "请查询订单" })).resolves.toEqual([
    { pluginID: "crm", status: "active", source: "automatic" },
  ])
  await expect(runtime.pluginRuntime.listActive("session-1")).resolves.toMatchObject([{ pluginID: "crm" }])
  await runtime.close()
})

test("exposes mounted plugin tools only to the active session", async () => {
  const fixture = await createToolFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })
  const request: ToolRequest = {
    sessionID: "session-1",
    toolName: "plugin__crm__order_query",
    action: "plugin__crm__order_query",
    resource: "order-1",
    input: { orderID: "order-1" },
  }

  await expect(runtime.listTools("session-1")).resolves.toEqual([])
  await runtime.activate({ sessionID: "session-1", pluginID: "crm", source: "explicit" })
  await expect(runtime.listTools("session-1")).resolves.toMatchObject([{ name: "plugin__crm__order_query" }])
  await expect(runtime.listTools("session-2")).resolves.toEqual([])
  await expect(runtime.executeTool(request)).resolves.toMatchObject({ ok: true, output: "order-1" })
  await runtime.deactivate({ sessionID: "session-1", pluginID: "crm" })
  await expect(runtime.executeTool(request)).resolves.toBeUndefined()
})

test("adds plugin tools to the model only after the Session activates the plugin", async () => {
  const fixture = await createToolFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const toolNames: string[][] = []
  const model: ModelPort = {
    async *prompt(input) {
      toolNames.push((input.tools ?? []).map((tool) => tool.name))
      yield { type: "text", content: "完成" }
      yield { type: "completed" }
    },
  }
  const pluginRuntime = createNexumPluginRuntime({ registry, permission: { evaluate: async () => "allow" } })
  const runtime = createEmbeddedRuntime({ pluginRegistry: registry, pluginRuntime, model })
  const session = await runtime.sessions.create({ directory: fixture.root })

  await runtime.prompt({ sessionID: session.sessionID, text: "写一首诗" })
  await runtime.prompt({ sessionID: session.sessionID, text: "请查询订单" })

  expect(toolNames[0]?.some((name) => name.startsWith("plugin__"))).toBe(false)
  expect(toolNames[1]).toContain("plugin__crm__order_query")
  await runtime.close()
})

test("does not execute a plugin entry when activation permission is denied", async () => {
  const fixture = await createMountFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest }] },
  })
  const permission: PermissionPort = {
    async evaluate(request) {
      expect(request).toMatchObject({ action: "plugin.activate", resource: "crm" })
      return "deny"
    },
  }
  const runtime = createNexumPluginRuntime({ registry, permission })

  await expect(runtime.activate({ sessionID: "session-1", pluginID: "crm", source: "explicit" })).rejects.toMatchObject({
    code: "plugin_permission_denied",
    pluginID: "crm",
  })
  await expect(runtime.listActive("session-1")).resolves.toEqual([])
  await expect(Bun.file(fixture.marker).text()).rejects.toThrow()
})

test("passes the opaque session extension context to plugin hooks", async () => {
  const fixture = await createHookFixture()
  const extensionContext = { tenant: { key: "tenant-a" }, dimensions: ["project-a"], opaque: true }
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest: hookManifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })

  await runtime.activate({ sessionID: "session-1", pluginID: "usage", source: "explicit", extensionContext })
  await runtime.dispatch({
    eventType: "run.completed",
    sessionID: "session-1",
    data: { usage: { inputTokens: 3, outputTokens: 5 } },
  })

  const event = await Bun.file(fixture.marker).json() as NexumPluginHookEvent
  expect(event).toMatchObject({
    protocol: "nexum.plugin-hook.v1",
    eventType: "run.completed",
    sessionID: "session-1",
    extensionContext,
    data: { usage: { inputTokens: 3, outputTokens: 5 } },
  } satisfies Partial<NexumPluginHookEvent>)
  expect(event.eventID).toBeString()
  expect(event.occurredAt).toBeString()
})

test("isolates plugin hook failures from the runtime and records a diagnostic", async () => {
  const fixture = await createHookFixture(true)
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest: hookManifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })

  await runtime.activate({ sessionID: "session-1", pluginID: "usage", source: "explicit", extensionContext: {} })
  await expect(runtime.dispatch({ eventType: "run.completed", sessionID: "session-1", data: {} })).resolves.toBeUndefined()
  await expect(runtime.listDiagnostics()).resolves.toMatchObject([
    { code: "plugin_hook_failed", pluginID: "usage", sessionID: "session-1", eventType: "run.completed" },
  ])
})

test("runs loop hooks with a host-provided model port and returns runtime messages", async () => {
  const fixture = await createLoopHookFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest: loopHookManifest }] },
  })
  const prompts: string[] = []
  const runtime = createNexumPluginRuntime({
    registry,
    model: async () => ({
      async *stream() {
        yield { type: "text", content: "decompose" }
        yield { type: "completed" }
      },
      complete: async (input) => {
        prompts.push(input.messages.map((message) => message.content ?? "").join("\n"))
        return { text: "decompose" }
      },
    }),
  })

  await runtime.activate({ sessionID: "session-1", pluginID: "orchestrator", source: "automatic" })

  await expect(runtime.runLoopHooks({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "构建一个复杂的系统",
    messages: [{ role: "user", content: "构建一个复杂的系统" }],
  })).resolves.toMatchObject({
    runtimeMessages: [{ role: "system", content: "analysis:decompose" }],
  })
  expect(prompts).toEqual(["请分析任务\n构建一个复杂的系统"])
})

test("runs loop hooks in priority order and isolates a failed hook", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-loop-hook-order-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  await writeFile(entry, `export default {
  async mount() {
    return {
      capabilities: ["task-analysis"],
      loopHooks: [
        { id: "late", priority: 20, phases: ["prompt.received"], async handle() { return { runtimeMessages: [{ role: "system", content: "late" }] } } },
        { id: "broken", priority: 10, phases: ["prompt.received"], async handle() { throw new Error("broken") } },
        { id: "early", priority: 0, phases: ["prompt.received"], async handle(input) { return { runtimeMessages: [{ role: "system", content: "early:" + (input.messages?.length ?? 0) }] } } },
      ],
      async unmount() {},
    }
  },
}`)
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: root, entryPath: entry, manifest: loopHookManifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })
  await runtime.activate({ sessionID: "session-1", pluginID: "orchestrator", source: "automatic" })

  await expect(runtime.runLoopHooks({
    phase: "prompt.received",
    sessionID: "session-1",
    messages: [{ role: "user", content: "任务" }],
  })).resolves.toMatchObject({
    runtimeMessages: [
      { role: "system", content: "early:1" },
      { role: "system", content: "late" },
    ],
  })
  await expect(runtime.listDiagnostics()).resolves.toMatchObject([
    { code: "plugin_loop_hook_failed", pluginID: "orchestrator", sessionID: "session-1" },
  ])
})

test("keeps the first orchestration plan when hooks return conflicting plans", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-plan-conflict-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  await writeFile(entry, `export default {
  async mount() {
    return {
      capabilities: ["task-analysis"],
      loopHooks: [
        { id: "first", priority: 0, phases: ["prompt.received"], async handle() { return { orchestrationPlan: { planID: "plan-first" } } } },
        { id: "second", priority: 1, phases: ["prompt.received"], async handle() { return { orchestrationPlan: { planID: "plan-second" } } } },
      ],
      async unmount() {},
    }
  },
}`)
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: root, entryPath: entry, manifest: loopHookManifest }] },
  })
  const runtime = createNexumPluginRuntime({ registry })
  await runtime.activate({ sessionID: "session-1", pluginID: "orchestrator", source: "automatic" })

  await expect(runtime.runLoopHooks({ phase: "prompt.received", sessionID: "session-1" })).resolves.toMatchObject({
    orchestrationPlan: { planID: "plan-first" },
  })
  await expect(runtime.listDiagnostics()).resolves.toContainEqual({
    code: "plugin_loop_hook_failed",
    pluginID: "orchestrator",
    sessionID: "session-1",
  })
})

test("creates a no-tool model port for Plugin analysis", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-port-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "text", content: "分析结果" }
      yield { type: "completed", usage: { promptTokens: 2, completionTokens: 3 } }
    },
  }
  const port = createNexumPluginModelPort({ model, pluginID: "orchestrator", sessionID: session.sessionID, sessions })

  await expect(port.complete({
    purpose: "task-analysis",
    messages: [{ role: "user", content: "分析这个任务" }],
  })).resolves.toEqual({ text: "分析结果", usage: { promptTokens: 2, completionTokens: 3 } })
  expect(prompts[0]).toMatchObject({ sessionID: `plugin:${session.sessionID}`, tools: [], toolChoice: "none" })
})

test("keeps Plugin analysis alive while the provider continues emitting chunks", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-idle-timeout-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const port = createNexumPluginModelPort({
    model: {
      async *prompt() {
        yield { type: "text", content: "{" }
        await Bun.sleep(20)
        yield { type: "text", content: "\"ok\":true" }
        await Bun.sleep(20)
        yield { type: "text", content: "}" }
        yield { type: "completed" }
      },
    },
    pluginID: "orchestrator",
    sessionID: session.sessionID,
    sessions,
    timeoutMs: 30,
  })

  await expect(port.complete({ purpose: "task-analysis", messages: [{ role: "user", content: "分析任务" }] })).resolves.toEqual({ text: '{"ok":true}' })
})

test("times out Plugin analysis when no provider chunk arrives", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-timeout-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const port = createNexumPluginModelPort({
    model: {
      async *prompt() {
        await Bun.sleep(40)
        yield { type: "completed" }
      },
    },
    pluginID: "orchestrator",
    sessionID: session.sessionID,
    sessions,
    timeoutMs: 10,
  })

  await expect(port.complete({ purpose: "task-analysis", messages: [{ role: "user", content: "分析任务" }] })).rejects.toThrow("Plugin 模型调用超时")
})

test("bounds total Plugin analysis duration even when reasoning keeps streaming", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-total-timeout-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const port = createNexumPluginModelPort({
    model: {
      async *prompt(input) {
        while (!input.signal?.aborted) {
          yield { type: "reasoning", reasoningContent: "持续分析" }
          await Bun.sleep(1)
        }
      },
    },
    pluginID: "orchestrator",
    sessionID: session.sessionID,
    sessions,
    timeoutMs: 30,
    maxDurationMs: 10,
  })

  await expect(port.complete({ purpose: "task-analysis", messages: [{ role: "user", content: "分析任务" }] })).rejects.toThrow("Plugin 模型调用总时限")
})

test("force-stops a Plugin stream when the provider ignores AbortSignal", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-ignored-abort-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const port = createNexumPluginModelPort({
    model: {
      async *prompt() {
        await new Promise<void>(() => undefined)
      },
    },
    pluginID: "orchestrator",
    sessionID: session.sessionID,
    sessions,
    timeoutMs: 1_000,
    maxDurationMs: 10,
  })

  await expect(port.complete({ purpose: "task-analysis", messages: [{ role: "user", content: "分析任务" }] })).rejects.toThrow("Plugin 模型调用总时限")
})

test("streams the provider reasoning chunks and publishes the Plugin model trace", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-trace-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const events: Array<{ readonly type: string; readonly data?: Record<string, unknown> }> = []
  const model: ModelPort = {
    async *prompt() {
      yield { type: "reasoning", reasoningContent: "先识别模块" }
      yield { type: "reasoning", reasoningContent: "再判断依赖" }
      yield { type: "text", content: "任务拆解" }
      yield { type: "completed", finishReason: "stop" }
    },
  }
  const port = createNexumPluginModelPort({
    model,
    pluginID: "orchestrator",
    sessionID: session.sessionID,
    sessions,
    events: { publish: async (event) => { events.push({ type: event.type, data: event.data }) } },
  })

  const chunks = []
  for await (const chunk of port.stream({
    purpose: "task-analysis",
    messages: [{ role: "user", content: "分析这个任务" }],
  })) chunks.push(chunk)

  expect(chunks).toEqual([
    { type: "reasoning", content: "先识别模块" },
    { type: "reasoning", content: "再判断依赖" },
    { type: "text", content: "任务拆解" },
    { type: "completed", finishReason: "stop" },
  ])
  expect(events.map((event) => event.type)).toEqual([
    "plugin.model.started",
    "plugin.model.reasoning",
    "plugin.model.reasoning",
    "plugin.model.text",
    "plugin.model.completed",
  ])
  expect(events[1]?.data).toMatchObject({ pluginID: "orchestrator", delta: "先识别模块" })
})

test("marks provider reasoning as unavailable without fabricating a trace", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-plugin-model-unavailable-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const events: string[] = []
  const port = createNexumPluginModelPort({
    model: {
      async *prompt() {
        yield { type: "text", content: "只有结论" }
        yield { type: "completed" }
      },
    },
    pluginID: "orchestrator",
    sessionID: session.sessionID,
    sessions,
    events: { publish: async (event) => { events.push(event.type) } },
  })

  await port.complete({ purpose: "task-analysis", messages: [{ role: "user", content: "分析任务" }] })

  expect(events).toContain("plugin.model.reasoning.unavailable")
  expect(events).not.toContain("plugin.model.reasoning")
})

test("automatically activates loop plugins before the main model call", async () => {
  const fixture = await createLoopHookFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest: loopHookManifest }] },
  })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      if (input.toolChoice === "none") {
        yield { type: "text", content: "decompose" }
      }
      yield { type: "completed" }
    },
  }
  const runtime = createEmbeddedRuntime({
    model,
    pluginRegistry: registry,
    automaticLoopPluginIDs: ["orchestrator"],
    loopHooks: {
      run: async () => ({ runtimeMessages: [{ role: "system", content: "host-context" }] }),
    },
  })
  const session = await runtime.sessions.create({ directory: fixture.root })

  await runtime.prompt({ sessionID: session.sessionID, text: "构建一个复杂的系统" })

  expect(prompts).toHaveLength(2)
  expect(prompts[0]?.tools).toEqual([])
  expect(prompts[1]?.messages).toContainEqual(expect.objectContaining({ content: "analysis:decompose" }))
  expect(prompts[1]?.messages).toContainEqual(expect.objectContaining({ content: "host-context" }))
  await runtime.close()
})

test("automatically dispatches a Plugin orchestration plan through Runtime", async () => {
  const fixture = await createOrchestrationLoopHookFixture()
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest: loopHookManifest }] },
  })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "text", content: "完成" }
      yield { type: "completed" }
    },
  }
  const runtime = createEmbeddedRuntime({
    model,
    pluginRegistry: registry,
    automaticLoopPluginIDs: ["orchestrator"],
  })
  const session = await runtime.sessions.create({ directory: fixture.root })

  await runtime.prompt({ sessionID: session.sessionID, text: "构建一个复杂的系统" })

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const [child] = await runtime.subagentCoordinator.list(session.sessionID)
    if (child?.status === "completed") break
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  await expect(runtime.subagentCoordinator.list(session.sessionID)).resolves.toMatchObject([{
    name: "后端 Agent",
    status: "completed",
  }])
  expect(prompts.some((input) => input.toolChoice === "none")).toBe(true)
  await runtime.close()
})

test("dispatches runtime events with the Session context", async () => {
  const fixture = await createHookFixture()
  const extensionContext = { tenant: "tenant-a", product: "craft" }
  const registry = createNexumPluginRegistry({
    source: { discover: async () => [{ address: fixture.root, entryPath: fixture.entry, manifest: hookManifest }] },
  })
  const pluginRuntime = createNexumPluginRuntime({ registry })
  const runtime = createEmbeddedRuntime({
    pluginRegistry: registry,
    pluginRuntime,
    model: {
      async *prompt() {
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
  })
  const session = await runtime.sessions.create({ directory: fixture.root, extensionContext })
  await pluginRuntime.activate({ sessionID: session.sessionID, pluginID: "usage", source: "explicit", extensionContext })

  await runtime.prompt({ sessionID: session.sessionID, text: "记录本次运行", requestId: "request-1" })

  const event = await Bun.file(fixture.marker).json() as NexumPluginHookEvent
  expect(event).toMatchObject({
    protocol: "nexum.plugin-hook.v1",
    eventType: "run.completed",
    sessionID: session.sessionID,
    extensionContext,
  })
  await runtime.close()
})

const hookManifest: NexumPluginManifest = {
  id: "usage",
  version: "1.0.0",
  description: "接收运行事件",
  routing: { intents: [], examples: [], keywords: [] },
  exports: [{
    id: "usage.events",
    kind: "hook",
    description: "运行事件 Hook",
    protocol: "nexum.plugin-hook.v1",
    scope: "session",
    events: ["run.completed"],
  }],
  permissions: [],
}

const loopHookManifest: NexumPluginManifest = {
  id: "orchestrator",
  version: "1.0.0",
  description: "分析任务结构",
  routing: { intents: [], examples: [], keywords: [] },
  exports: [{ id: "task-analysis", kind: "loop-hook", description: "分析任务结构" }],
  permissions: [],
}

async function createMountFixture(prefix = "") {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-runtime-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  const marker = join(root, "lifecycle.log")
  await writeFile(entry, `${prefix}\n${mountSource(marker)}`)
  await mkdir(join(root, "empty"))
  return { root, entry, marker }
}

function mountSource(marker: string): string {
  return `export default {
  async mount(context) {
    await Bun.write(${JSON.stringify(marker)}, \`mounted:\${context.sessionID}\\n\`)
    return {
      capabilities: ["order.query"],
      async unmount() {
        await Bun.write(
          ${JSON.stringify(marker)},
          (await Bun.file(${JSON.stringify(marker)}).text()) + \`unmounted:\${context.sessionID}\\n\`,
        )
      },
    }
  },
}`
}

async function createToolFixture() {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-tool-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  await writeFile(entry, `export default {
  async mount() {
    return {
      capabilities: ["order.query"],
      tools: [{
        definition: {
          name: "order.query",
          description: "查询订单",
          parameters: { type: "object", properties: { orderID: { type: "string" } }, required: ["orderID"] },
        },
        async execute(request) {
          return { ok: true, output: request.input.orderID }
        },
      }],
      async unmount() {},
    }
  },
}`)
  return { root, entry }
}

async function createHookFixture(fails = false) {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-hook-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  const marker = join(root, "hook.json")
  await writeFile(entry, `export default {
  async mount(context) {
    return {
      capabilities: ["usage.events"],
      hooks: [{
        id: "usage.events",
        events: ["run.completed"],
        async handle(event) {
          ${fails ? "throw new Error(\"hook failed\")" : `await Bun.write(${JSON.stringify(marker)}, JSON.stringify(event))`}
        },
      }],
      async unmount() {},
    }
  },
}`)
  return { root, entry, marker }
}

async function createLoopHookFixture() {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-loop-hook-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  await writeFile(entry, `export default {
  async mount(context) {
    return {
      capabilities: ["task-analysis"],
      loopHooks: [{
        id: "task-analysis",
        phases: ["prompt.received"],
        async handle(input) {
          const result = await context.services.model.complete({
            purpose: "task-analysis",
            messages: [
              { role: "system", content: "请分析任务" },
              { role: "user", content: input.text ?? "" },
            ],
          })
          return {
            runtimeMessages: [{ role: "system", content: "analysis:" + result.text }],
          }
        },
      }],
      async unmount() {},
    }
  },
}`)
  return { root, entry }
}

async function createOrchestrationLoopHookFixture() {
  const root = await mkdtemp(join(tmpdir(), "nexum-plugin-orchestration-hook-"))
  directories.push(root)
  const entry = join(root, "index.ts")
  await writeFile(entry, `export default {
  async mount(context) {
    return {
      capabilities: ["task-analysis"],
      loopHooks: [{
        id: "task-analysis",
        phases: ["prompt.received"],
        async handle(input) {
          await context.services.model.complete({
            purpose: "task-analysis",
            messages: [{ role: "user", content: input.text ?? "" }],
          })
          if (!(input.text ?? "").includes("复杂的系统")) return {}
          return {
            orchestrationPlan: {
              schemaVersion: "1",
              planID: "plugin-plan-1",
              parentExecution: { sessionID: input.sessionID, executionID: input.executionID },
              strategy: "single",
              worktreePolicy: "isolated",
              state: "proposed",
              tasks: [{
                id: "task-1",
                title: "实现后端",
                description: "实现后端模块",
                dependsOn: [],
                parallelizable: false,
                inputs: ["需求"],
                outputs: ["后端代码"],
                acceptanceCriteria: ["测试通过"],
                priority: "high",
              }],
              delegations: [{
                id: "delegation-1",
                name: "后端 Agent",
                mission: "实现后端模块",
                taskIDs: ["task-1"],
                scope: ["packages/backend"],
                dependsOn: [],
                deliverables: ["后端代码"],
                acceptanceCriteria: ["测试通过"],
                state: "queued",
              }],
            },
          }
        },
      }],
      async unmount() {},
    }
  },
}`)
  return { root, entry }
}
