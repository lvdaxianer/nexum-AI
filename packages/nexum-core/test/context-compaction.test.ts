import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  type EventSink,
  type ModelPort,
  type PermissionPort,
  type ToolPort,
} from "../src/index.ts"
import { createNexumCodingLoop, createNexumSessionService } from "./test-ports.ts"
import type { ContextCompactionPort } from "../src/context.ts"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("compacts accumulated tool history before the next model step", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-compaction-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  let compactCalls = 0

  const model: ModelPort = {
    estimateContextTokens(input) {
      const inputTokens = input.messages?.some((message) => message.role === "tool") ? 100 : 1
      return {
        inputTokens,
        source: "heuristic",
        confidence: "conservative",
        breakdown: { messages: inputTokens, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
      }
    },
    async *prompt(input) {
      prompts.push(input)
      if (prompts.length === 1) {
        yield { type: "tool-call", toolCallID: "call_read_001", toolName: "read", toolInput: { path: "README.md" } }
        return
      }
      yield { type: "completed" }
    },
  }
  const compaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      expect(input.messages).toHaveLength(4)
      return {
        summary: "用户要求读取 README，工具已经返回内容。",
        recentMessages: input.messages.slice(-1),
        context: [],
      }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "README 内容" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const eventSink: EventSink = {
    async publish(event) {
      events.push(event)
    },
  }

  const result = await createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions,
    events: eventSink,
    contextCompaction: compaction,
    compactionThreshold: 10,
    compactionKeepRecent: 1,
  }).run({ sessionID: session.sessionID, text: "请读取 README.md" })

  expect(result.status).toBe("completed")
  expect(compactCalls).toBe(1)
  expect(prompts[1]?.messages?.filter((message) => message.role !== "system" || (message.sourceID !== "runtime:language-profile" && message.sourceID !== "runtime:product-context"))).toEqual([
    {
      role: "system",
      content: "Context summary:\n用户要求读取 README，工具已经返回内容。",
      sourceID: "context:summary",
    },
    { role: "tool", toolCallID: "call_read_001", content: "README 内容" },
  ])
  expect(events.filter((event) => event.type !== "run.phase").map((event) => event.type)).toEqual([
    "assistant.thinking",
    "model.attempt",
    "tool.request",
    "tool.result",
    "context.compaction.started",
    "context.compaction.completed",
    "assistant.thinking",
    "model.attempt",
    "session.completed",
    "run.usage",
    "run.settled",
  ])

  await createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions,
    events: eventSink,
    contextCompaction: compaction,
    compactionThreshold: 10,
    compactionKeepRecent: 1,
  }).run({ sessionID: session.sessionID, text: "继续处理" })

  expect(compactCalls).toBe(1)
  expect(events.filter((event) => event.type === "context.compaction.started")).toHaveLength(1)
})

test("fails safely when context compaction cannot produce a summary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-compaction-failure-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  let modelCalls = 0
  let toolCalls = 0
  const events: string[] = []

  const model: ModelPort = {
    estimateContextTokens() {
      return {
        inputTokens: 100,
        source: "heuristic",
        confidence: "conservative",
        breakdown: { messages: 100, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
      }
    },
    async *prompt() {
      modelCalls += 1
      yield { type: "completed" }
    },
  }
  const compaction: ContextCompactionPort = {
    async compact() {
      throw new Error("摘要服务不可用")
    },
  }
  const tool: ToolPort = {
    async execute() {
      toolCalls += 1
      return { ok: true, output: "" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const eventSink: EventSink = {
    async publish(event) {
      events.push(event.type)
    },
  }

  await expect(
    createNexumCodingLoop({
      model,
      tool,
      permission,
      sessions,
      events: eventSink,
      contextCompaction: compaction,
      compactionThreshold: 10,
    }).run({ sessionID: session.sessionID, text: "继续任务" }),
  ).rejects.toThrow("摘要服务不可用")

  expect(modelCalls).toBe(0)
  expect(toolCalls).toBe(0)
  expect(events.filter((type) => type !== "run.phase")).toEqual(["context.compaction.started", "context.compaction.failed", "session.failed", "run.usage", "run.settled"])
})

test("uses the complete local prompt estimate at the unknown-capacity threshold", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-compaction-threshold-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const trigger = await sessions.create({ directory })
  const below = await sessions.create({ directory })
  const disabled = await sessions.create({ directory })
  const estimateInputs: Array<Parameters<NonNullable<ModelPort["estimateContextTokens"]>>[0]> = []
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  let compactCalls = 0
  const model: ModelPort = {
    estimateContextTokens(input) {
      estimateInputs.push(input)
      const inputTokens = input.text === "below" ? 143_359 : input.text === "disabled" ? 150_000 : 143_360
      return {
        inputTokens,
        source: "heuristic",
        confidence: "conservative",
        breakdown: {
          messages: inputTokens,
          reasoning: 0,
          toolCalls: 0,
          toolResults: 0,
          tools: 0,
          attachments: 0,
          toolChoice: 0,
          protocolOverhead: 0,
        },
      }
    },
    async *prompt() {
      yield { type: "completed" }
    },
  }
  const compaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      expect(input.messages.some((message) => message.role === "system" && message.sourceID === "runtime:product-context")).toBe(false)
      return { summary: "摘要", recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const createLoop = (threshold?: number) => createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: {
      async publish(event) {
        events.push(event)
      },
    },
    contextCompaction: compaction,
    ...(threshold !== undefined ? { compactionThreshold: threshold } : {}),
  })

  await createLoop().run({ sessionID: trigger.sessionID, text: "trigger" })
  await createLoop().run({ sessionID: below.sessionID, text: "below" })
  await createLoop(0).run({ sessionID: disabled.sessionID, text: "disabled" })

  const started = events.filter((event) => event.type === "context.compaction.started")
  expect(compactCalls).toBe(1)
  expect(started).toHaveLength(1)
  expect(started[0]?.data).toMatchObject({
    estimatedTokens: 143_360,
    source: "heuristic",
    confidence: "conservative",
  })
  expect(JSON.stringify(started[0]?.data)).not.toContain("trigger")
  expect(estimateInputs[0]?.messages?.some((message) => message.role === "system" && message.sourceID === "runtime:product-context")).toBe(true)
})

test("uses the model context window instead of the fallback threshold", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-compaction-capacity-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: string[] = []
  let compactCalls = 0
  const model: ModelPort = {
    contextWindow: 16_000,
    estimateContextTokens() {
      return {
        inputTokens: 5_000,
        source: "heuristic",
        confidence: "conservative",
        breakdown: { messages: 5_000, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
      }
    },
    async *prompt() {
      yield { type: "completed" }
    },
  }
  const result = await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push(event.type) } },
    contextCompaction: { async compact() { compactCalls += 1; return { summary: "摘要", recentMessages: [], context: [] } } },
  }).run({ sessionID: session.sessionID, text: "继续任务" })

  expect(result.status).toBe("completed")
  expect(compactCalls).toBe(0)
  expect(events).not.toContain("context.compaction.started")
})

test("uses context limits from the Session model snapshot", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-compaction-snapshot-capacity-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({
    directory,
    modelSnapshot: {
      modelID: "snapshot-model",
      protocol: "test-protocol",
      kind: "llm",
      capabilities: [],
      contextWindow: 16_000,
      configDigest: "sha256:test",
    },
  })
  const events: string[] = []
  let compactCalls = 0
  const model: ModelPort = {
    estimateContextTokens() {
      return {
        inputTokens: 5_000,
        source: "heuristic",
        confidence: "conservative",
        breakdown: { messages: 5_000, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
      }
    },
    async *prompt() {
      yield { type: "completed" }
    },
  }
  const result = await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push(event.type) } },
    contextCompaction: { async compact() { compactCalls += 1; return { summary: "摘要", recentMessages: [], context: [] } } },
  }).run({ sessionID: session.sessionID, text: "继续任务" })

  expect(result.status).toBe("completed")
  expect(compactCalls).toBe(0)
  expect(events).not.toContain("context.compaction.started")
})

test("uses a configured request budget before the provider context limit", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-compaction-request-budget-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: string[] = []
  let compactCalls = 0
  const model: ModelPort = {
    contextWindow: 1_000_000,
    estimateContextTokens() {
      return {
        inputTokens: 20_000,
        source: "heuristic",
        confidence: "conservative",
        breakdown: { messages: 20_000, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
      }
    },
    async *prompt() {
      yield { type: "completed" }
    },
  }
  const result = await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push(event.type) } },
    contextCompaction: {
      async compact() {
        compactCalls += 1
        return { summary: "摘要", recentMessages: [], context: [] }
      },
    },
    requestContextBudget: 10_000,
  }).run({ sessionID: session.sessionID, text: "继续任务" })

  expect(result.status).toBe("completed")
  expect(compactCalls).toBe(1)
  expect(events).toContain("context.compaction.started")
})
