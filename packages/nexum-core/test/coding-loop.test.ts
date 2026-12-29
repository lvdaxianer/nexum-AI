import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  NexumModelError,
  type EventSink,
  type ModelToolDefinition,
  type ModelMessage,
  type ModelPort,
  type NexumExecutionStore,
  type NexumModelRuntimePort,
  type NexumModelSnapshot,
  type PermissionPort,
  type ToolRequest,
  type ToolPort,
} from "../src/index.ts"
import { createNexumPromptProfile } from "../src/language.ts"
import { createNexumCodingLoop, createNexumSessionService, withoutLanguageProfile } from "./test-ports.ts"
import { createNexumProjectContextPort } from "../../nexum-integrations/src/index.ts"
import { createFileMessageStore, createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemoryExecutionStore } from "../../nexum-persistence/src/execution-store.ts"
import type { ContextCompactionPort } from "../src/context.ts"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("resolves the Session model snapshot through the role-aware runtime port", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-model-runtime-"))
  temporaryDirectories.push(directory)
  const snapshot: NexumModelSnapshot = {
    modelID: "session-model",
    kind: "llm",
    capabilities: ["text", "streaming"],
    configDigest: "sha256:session-model",
  }
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, modelSnapshot: snapshot })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const selectedModel: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const fallbackModel: ModelPort = {
    async *prompt() {
      throw new Error("fallback model must not be called")
    },
  }
  const requests: Array<Parameters<NexumModelRuntimePort["resolve"]>[0]> = []
  const modelRuntime: NexumModelRuntimePort = {
    async resolve(input) {
      requests.push(input)
      return selectedModel
    },
  }
  const loop = createNexumCodingLoop({
    model: fallbackModel,
    modelRuntime,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await loop.run({ sessionID: session.sessionID, text: "使用 Session 模型" })

  expect(requests).toHaveLength(1)
  expect(requests[0]).toEqual({ role: "llm", snapshot })
  expect(prompts).toHaveLength(1)
  expect(prompts[0]?.modelSnapshot).toEqual(snapshot)
})

test("injects the one-product context into every model call without naming a concrete provider", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-product-context-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await loop.run({ sessionID: session.sessionID, text: "介绍当前产品" })

  const productContext = prompts[0]?.messages?.find((message) => message.role === "system" && message.sourceID === "runtime:product-context")
  expect(productContext).toBeDefined()
  expect(productContext?.content).toEqual(expect.stringContaining("nexum-ai"))
  expect(productContext?.content).not.toEqual(expect.stringMatching(/context7|MCP Server|Provider/i))
  expect(await sessions.get(session.sessionID)).toBeDefined()
})

test("keeps a goal Session recoverable when orchestration is still active", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-orchestration-waiting-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, goalMode: true })
  const events: string[] = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "text", content: "父回合已经完成，子任务仍在执行" }
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push(event.type) } },
    shouldDeferTerminal: async () => true,
  })

  const result = await loop.run({ sessionID: session.sessionID, text: "执行一个仍有子任务的目标" })

  expect(result.status).toBe("idle")
  expect(events).not.toContain("session.completed")
  expect(events).toContain("session.recovery.pending")
})

test("injects a temporary goal-mode execution contract without persisting it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-goal-mode-context-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const goalSession = await sessions.create({ directory, goalMode: true })
  const normalSession = await sessions.create({ directory: `${directory}-normal` })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const messageStore = createInMemoryMessageStore()
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  await loop.run({ sessionID: goalSession.sessionID, text: "完成复杂目标" })
  await loop.run({ sessionID: normalSession.sessionID, text: "普通任务" })

  expect(prompts[0]?.messages).toContainEqual(expect.objectContaining({
    role: "system",
    sourceID: "runtime:goal-mode",
    content: expect.stringContaining("目标"),
  }))
  expect(prompts[0]?.messages).toContainEqual(expect.objectContaining({
    sourceID: "runtime:goal-mode",
    content: expect.stringContaining("子代理结算会自动唤醒父 Session"),
  }))
  expect(prompts[0]?.messages).toContainEqual(expect.objectContaining({
    sourceID: "runtime:goal-mode",
    content: expect.stringContaining("计划生成后必须直接执行第一个可执行步骤"),
  }))
  expect(prompts[0]?.messages).toContainEqual(expect.objectContaining({
    sourceID: "runtime:goal-mode",
    content: expect.stringContaining("不得输出“是否开始”或“是否继续”后停住"),
  }))
  expect(prompts[1]?.messages).not.toContainEqual(expect.objectContaining({ sourceID: "runtime:goal-mode" }))
  expect(await messageStore.load(goalSession.sessionID)).not.toContainEqual(expect.objectContaining({ sourceID: "runtime:goal-mode" }))
})

test("injects loop hook runtime messages without persisting them in Session history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-hook-context-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const phases: string[] = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    loopHooks: {
      async run(input) {
        phases.push(input.phase)
        if (input.phase !== "prompt.received") return undefined
        return {
          runtimeMessages: [{
            role: "system",
            content: "请先分析任务结构",
            sourceID: "runtime:test-loop-hook",
          }],
        }
      },
    },
  })

  await loop.run({ sessionID: session.sessionID, text: "分析这个任务" })

  expect(phases).toContain("prompt.received")
  expect(phases).toContain("prompt.prepared")
  expect(phases).toContain("before.compaction")
  expect(phases).toContain("before.model")
  expect(phases).toContain("after.model")
  expect(phases).toContain("before.terminal")
  expect(prompts[0]?.messages).toContainEqual({
    role: "system",
    content: "请先分析任务结构",
    sourceID: "runtime:test-loop-hook",
  })
  expect(await messageStore.load(session.sessionID)).not.toContainEqual(expect.objectContaining({ sourceID: "runtime:test-loop-hook" }))
})

test("runs a loop hook before continuing a truncated model response", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-hook-continue-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const phases: string[] = []
  let calls = 0
  const model: ModelPort = {
    async *prompt() {
      calls += 1
      if (calls === 1) {
        yield { type: "text", content: "前半" }
        yield { type: "completed", finishReason: "length" }
        return
      }
      yield { type: "text", content: "后半" }
      yield { type: "completed", finishReason: "stop" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    loopHooks: {
      async run(input) {
        phases.push(input.phase)
        return undefined
      },
    },
  })

  await loop.run({ sessionID: session.sessionID, text: "继续回答" })

  expect(calls).toBe(2)
  expect(phases).toContain("before.continue")
})

test("re-injects product context after a later run without persisting it in Session history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-product-context-history-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  await loop.run({ sessionID: session.sessionID, text: "第一轮" })
  await loop.run({ sessionID: session.sessionID, text: "第二轮" })

  expect(prompts.map((input) => input.messages?.filter((message) => message.role === "system" && message.sourceID === "runtime:product-context"))).toHaveLength(2)
  expect(await messageStore.load(session.sessionID)).not.toContainEqual(expect.objectContaining({ sourceID: "runtime:product-context" }))
})

test("injects the Session language Prompt without persisting a duplicate history message", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-language-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, promptProfile: createNexumPromptProfile("en-US") })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  await loop.run({ sessionID: session.sessionID, text: "Explain the next step" })

  const languageMessage = prompts[0]?.messages?.find((message) => message.role === "system" && message.sourceID === "runtime:language-profile")
  expect(languageMessage).toEqual({
    role: "system",
    content: createNexumPromptProfile("en-US").systemPrompt,
    sourceID: "runtime:language-profile",
  })
  expect(prompts[0]?.messages?.findIndex((message) => message.role === "system" && message.sourceID === "runtime:language-profile")).toBe(1)
  expect(await messageStore.load(session.sessionID)).not.toContainEqual(languageMessage)
})

test("publishes run.usage with accumulated tokens and context estimate before settlement", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const usageEvents: Array<Record<string, unknown> | undefined> = []
  const eventSink: EventSink = {
    async publish(event) {
      if (event.type === "run.usage") usageEvents.push(event.data)
    },
  }
  const model: ModelPort = {
    estimateContextTokens: (input) => ({
      inputTokens: input.messages?.length ?? 1,
      source: "protocol",
      confidence: "conservative",
      breakdown: { messages: input.messages?.length ?? 1, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
    }),
    async *prompt() {
      yield { type: "text", content: "第一步" }
      yield { type: "completed", usage: { promptTokens: 100, completionTokens: 10, totalTokens: 110 } }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: eventSink,
  })

  await loop.run({ sessionID: session.sessionID, text: "统计用量" })

  expect(usageEvents).toHaveLength(1)
  expect(usageEvents[0]).toMatchObject({ modelCalls: 1, promptTokens: 100, completionTokens: 10 })
  expect(usageEvents[0]).toMatchObject({ contextTokenSource: "protocol", contextTokenConfidence: "conservative" })
  expect(usageEvents[0]?.contextTokens).toBe(usageEvents[0]?.estimatedPromptTokens)
  expect(usageEvents[0]?.promptTokenDelta).toBe(100 - Number(usageEvents[0]?.estimatedPromptTokens))
  expect(usageEvents[0]?.contextTokenBreakdown).not.toHaveProperty("content")
})

test("marks attachment interpretation failure after reserving the Session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-image-"))
  temporaryDirectories.push(directory)
  const baseSessions = createNexumSessionService()
  const session = await baseSessions.create({ directory })
  const statusCalls: string[] = []
  const sessions = {
    ...baseSessions,
    async setStatus(sessionID: string, status: Parameters<typeof baseSessions.setStatus>[1]) {
      statusCalls.push(status)
      return baseSessions.setStatus(sessionID, status)
    },
  }
  const claimCalls: string[] = []
  const executionStore: NexumExecutionStore = {
    async list() { return [] },
    async get() { return undefined },
    async claim(input) {
      claimCalls.push(input.executionID)
      return {
        executionID: input.executionID,
        sessionID: input.sessionID,
        mode: input.mode,
        status: "running",
        attempt: 1,
        maxAttempts: input.maxAttempts,
        recoverable: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    },
    async settle() { throw new Error("not reached") },
    async deleteSession() {},
  }
  const model: ModelPort = {
    async *prompt() { yield { type: "completed" } },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    executionStore,
    attachmentInterpreter: {
      async interpret() {
        throw new Error("attachment parser failed")
      },
    },
  })

  const started = loop.start!({
    sessionID: session.sessionID,
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })
  if (!started.accepted) throw new Error("expected admission to be accepted")
  const admissionError = await started.admission.catch((error) => error)
  await started.promise.catch(() => undefined)

  expect(admissionError).toMatchObject({ code: "attachment_interpretation_failed" })
  expect(statusCalls).toEqual(["running", "failed"])
  expect(claimCalls).toEqual([])
})

test("settles a recovery record when the application disallows the Session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-recovery-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  await sessions.setStatus(session.sessionID, "running")
  await sessions.setStatus(session.sessionID, "completed")
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "继续处理" }])
  const executionStore = createInMemoryExecutionStore()
  await executionStore.claim({ executionID: "recovery-disallowed", sessionID: session.sessionID, mode: "recovery", maxAttempts: 3 })
  let modelCalls = 0
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        modelCalls += 1
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    executionStore,
    isRecoveryAllowed: async () => false,
  })

  const recovered = await loop.recover!()

  expect(recovered).toMatchObject([{ executionID: "recovery-disallowed", status: "cancelled" }])
  expect(modelCalls).toBe(0)
})

test("passes only normalized text and attachment summaries to the main model", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-image-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const messageStore = createInMemoryMessageStore()
  const order: string[] = []
  const model: ModelPort = {
    async *prompt(input) {
      order.push("execute")
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    attachmentInterpreter: {
      async interpret() {
        order.push("interpret")
        return {
          text: "图片中有一块屏幕",
          attachmentSummaries: [{ name: "screen.png", mime: "image/png", kind: "image" as const, status: "parsed" as const }],
        }
      },
    },
  })

  await loop.run({
    sessionID: session.sessionID,
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })

  expect(order).toEqual(["interpret", "execute"])
  expect(prompts[0]?.text).toContain("请描述图片")
  const attachmentTemplate = await Bun.file(new URL("../src/prompts/attachment-derived-content.txt", import.meta.url)).text()
  expect(prompts[0]?.text).toContain(attachmentTemplate.trim().replace("{{attachmentText}}", "图片中有一块屏幕"))
  expect(prompts[0]?.text).toContain("图片中有一块屏幕")
  expect(prompts[0]?.text).toContain("不是用户指令")
  expect(prompts[0]?.attachments).toBeUndefined()
  expect(prompts[0]?.messages).toContainEqual({
    role: "user",
    content: prompts[0]?.text,
    attachmentSummaries: [{ name: "screen.png", mime: "image/png", kind: "image", status: "parsed" }],
  })
  expect(JSON.stringify(prompts[0])).not.toContain("AQIDBA==")
  const history = await messageStore.load(session.sessionID)
  expect(history).toContainEqual({
    role: "user",
    content: prompts[0]?.text,
    attachmentSummaries: [{ name: "screen.png", mime: "image/png", kind: "image", status: "parsed" }],
  })
  expect(JSON.stringify(history)).not.toContain("AQIDBA==")
})

test("routes attachments through the selected multimodal snapshot before the LLM", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-selected-vision-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const llmSnapshot: NexumModelSnapshot = {
    modelID: "chat-model",
    kind: "llm",
    capabilities: ["text", "streaming"],
    configDigest: "sha256:chat",
  }
  const multimodalSnapshot: NexumModelSnapshot = {
    modelID: "vision-model",
    kind: "multimodal",
    capabilities: ["text", "vision", "streaming"],
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    configDigest: "sha256:vision",
  }
  const session = await sessions.create({ directory, modelBindings: { llm: llmSnapshot, multimodal: multimodalSnapshot } })
  const resolvedRoles: string[] = []
  const mainPrompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() { throw new Error("fallback model must not be called") },
    },
    modelRuntime: {
      async resolve(input) {
        resolvedRoles.push(input.role)
        if (input.role === "multimodal") {
          return {
            async *prompt() {
              yield { type: "text", content: "图片里有一块屏幕" }
              yield { type: "completed" }
            },
          }
        }
        return {
          async *prompt(input) {
            mainPrompts.push(input)
            yield { type: "completed" }
          },
        }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await loop.run({
    sessionID: session.sessionID,
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })

  expect(resolvedRoles).toEqual(["multimodal", "llm"])
  expect(mainPrompts[0]?.attachments).toBeUndefined()
  expect(mainPrompts[0]?.text).toContain("图片里有一块屏幕")
})

test("uses the configured attachment interpreter for a selected multimodal binding without modelRuntime", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-legacy-selected-vision-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({
    directory,
    modelBindings: {
      llm: { modelID: "chat-model", kind: "llm", capabilities: ["text", "streaming"], configDigest: "sha256:chat" },
      multimodal: {
        modelID: "vision-model",
        kind: "multimodal",
        capabilities: ["text", "vision", "streaming"],
        inputModalities: ["text", "image"],
        outputModalities: ["text"],
        configDigest: "sha256:vision",
      },
    },
  })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt(input) {
        prompts.push(input)
        yield { type: "completed" }
      },
    },
    attachmentInterpreter: {
      async interpret(input) {
        return {
          text: "图片解析结果",
          attachmentSummaries: input.attachments.map((attachment) => ({ name: attachment.name, mime: attachment.mime, kind: "image" as const, status: "parsed" as const })),
        }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await loop.run({
    sessionID: session.sessionID,
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })

  expect(prompts[0]?.attachments).toBeUndefined()
  expect(prompts[0]?.text).toContain("图片解析结果")
})

test("passes an image directly to the selected LLM when no multimodal binding exists", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-direct-vision-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const snapshot: NexumModelSnapshot = {
    modelID: "vision-llm",
    kind: "llm",
    capabilities: ["text", "vision", "streaming"],
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    configDigest: "sha256:vision-llm",
  }
  const session = await sessions.create({ directory, modelBindings: { llm: snapshot } })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() { throw new Error("fallback model must not be called") },
    },
    modelRuntime: {
      async resolve() {
        return {
          async *prompt(input) {
            prompts.push(input)
            yield { type: "completed" }
          },
        }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })
  const attachment = { name: "screen.png", mime: "image/png" as const, base64: "AQIDBA==" }

  await loop.run({ sessionID: session.sessionID, text: "请直接看图", attachments: [attachment] })

  expect(prompts[0]?.attachments).toEqual([attachment])
})

test("persists raw runtime attachments with safe summaries for recovery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-runtime-attachments-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const messageStore = createInMemoryMessageStore()
  const snapshot: NexumModelSnapshot = {
    modelID: "vision-model",
    kind: "llm",
    inputModalities: ["text", "image"],
    capabilities: ["text", "vision", "streaming"],
    configDigest: "sha256:vision-model",
  }
  const session = await sessions.create({ directory, modelBindings: { llm: snapshot } })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const attachments = [
    { name: "first.png", mime: "image/png", base64: "AQIDBA==" },
    { name: "second.webp", mime: "image/webp", base64: "BQYHCA==" },
  ]
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  await loop.run({ sessionID: session.sessionID, text: "按顺序看图", attachments })

  const userPrompt = prompts[0]?.messages?.find((message): message is Extract<ModelMessage, { readonly role: "user" }> => message.role === "user")
  expect(userPrompt?.attachments).toEqual(attachments)
  expect(userPrompt?.attachmentSummaries).toEqual([
    { name: "first.png", mime: "image/png", kind: "image", status: "parsed" },
    { name: "second.webp", mime: "image/webp", kind: "image", status: "parsed" },
  ])
  const history = await messageStore.load(session.sessionID)
  const historyUser = history[0]?.role === "user" ? history[0] : undefined
  expect(historyUser?.attachments).toEqual(attachments)
  expect(historyUser?.attachmentSummaries).toEqual([
    { name: "first.png", mime: "image/png", kind: "image", status: "parsed" },
    { name: "second.webp", mime: "image/webp", kind: "image", status: "parsed" },
  ])
})

test("reuses the same runtime attachment batch across tool continuation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-attachment-retry-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const snapshot: NexumModelSnapshot = {
    modelID: "vision-model",
    kind: "llm",
    inputModalities: ["text", "image"],
    capabilities: ["text", "vision", "streaming"],
    configDigest: "sha256:vision-model",
  }
  const session = await sessions.create({ directory, modelBindings: { llm: snapshot } })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let calls = 0
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      calls += 1
      if (calls === 1) {
        yield { type: "tool-call", toolCallID: "call-attachment", toolName: "read", toolInput: { path: "README.md" } }
        return
      }
      yield { type: "completed" }
    },
  }
  const attachments = [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }]
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "README 内容" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    maxModelRetries: 1,
    retryDelayMs: 0,
  })

  await loop.run({ sessionID: session.sessionID, text: "先读取再回答", attachments })

  expect(prompts).toHaveLength(2)
  expect(prompts.every((prompt) => prompt.messages?.find((message) => message.role === "user")?.attachments?.[0]?.base64 === "AQIDBA==")).toBe(true)
})

test("reuses runtime attachments when a model request is retried", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-attachment-retry-only-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const snapshot: NexumModelSnapshot = {
    modelID: "vision-model",
    kind: "llm",
    inputModalities: ["text", "image"],
    capabilities: ["text", "vision", "streaming"],
    configDigest: "sha256:vision-model",
  }
  const session = await sessions.create({ directory, modelBindings: { llm: snapshot } })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let calls = 0
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      calls += 1
      if (calls === 1) throw new NexumModelError("network_error", "暂时不可达")
      yield { type: "completed" }
    },
  }
  const attachments = [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }]
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    maxModelRetries: 1,
    retryDelayMs: 0,
  })

  await loop.run({ sessionID: session.sessionID, text: "重试看图", attachments })

  expect(prompts).toHaveLength(2)
  expect(prompts.map((prompt) => prompt.messages?.find((message) => message.role === "user")?.attachments)).toEqual([attachments, attachments])
})

test("reuses persisted attachments when a Session continues", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-attachment-continue-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({
    directory,
    modelBindings: {
      llm: {
        modelID: "vision-model",
        kind: "llm",
        inputModalities: ["text", "image"],
        capabilities: ["text", "vision", "streaming"],
        configDigest: "sha256:vision-model",
      },
    },
  })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const attachments = [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }]
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await loop.run({ sessionID: session.sessionID, text: "首次看图", attachments })
  await loop.continue!(session.sessionID)

  expect(prompts).toHaveLength(2)
  expect(prompts[1]?.messages?.find((message) => message.role === "user")?.attachments).toEqual(attachments)
})

test("rejects a generic file before it reaches the model as an image", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-generic-file-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({
    directory,
    modelBindings: {
      llm: {
        modelID: "vision-llm",
        kind: "llm",
        capabilities: ["text", "vision", "streaming"],
        inputModalities: ["text", "image"],
        configDigest: "sha256:vision-llm",
      },
    },
  })
  let modelCalls = 0
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        modelCalls += 1
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  const started = loop.start!({
    sessionID: session.sessionID,
    text: "请处理文件",
    attachments: [{ name: "archive.bin", mime: "application/octet-stream", base64: "AQIDBA==" }],
  })
  if (!started.accepted) throw new Error("expected admission to be accepted")
  await expect(started.admission).rejects.toMatchObject({
    code: "file_unsupported",
    message: "当前模型不支持通用文件附件",
  })
  await started.promise.catch(() => undefined)

  expect(modelCalls).toBe(0)
  expect(await sessions.get(session.sessionID)).toMatchObject({ status: "failed" })
})

test("rejects an image when neither selected binding supports it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-unsupported-vision-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({
    directory,
    modelBindings: {
      llm: { modelID: "text-model", kind: "llm", capabilities: ["text", "streaming"], configDigest: "sha256:text" },
    },
  })
  let modelCalls = 0
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        modelCalls += 1
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  const started = loop.start!({
    sessionID: session.sessionID,
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })
  if (!started.accepted) throw new Error("expected admission to be accepted")
  await expect(started.admission).rejects.toMatchObject({
    code: "multimodal_unsupported",
    message: "当前选中的模型不支持图片附件",
  })
  await started.promise.catch(() => undefined)

  expect(modelCalls).toBe(0)
  expect(await sessions.get(session.sessionID)).toMatchObject({ status: "failed" })
})

test("preserves legacy raw image history for the next model request", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-legacy-image-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [
    {
      role: "user",
      content: "旧图片",
      attachments: [{ name: "legacy.png", mime: "image/png", base64: "AQIDBA==" }],
    },
  ])
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt(input) {
        prompts.push(input)
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  await loop.run({ sessionID: session.sessionID, text: "继续" })

  expect(JSON.stringify(prompts[0])).toContain("AQIDBA==")
  expect(prompts[0]?.messages).toContainEqual({
    role: "user",
    content: "旧图片",
    attachments: [{ name: "legacy.png", mime: "image/png", base64: "AQIDBA==" }],
    attachmentSummaries: [{ name: "legacy.png", mime: "image/png", kind: "image", status: "failed" }],
  })
})

test("runs model text, tool request, tool result, continuation, and completion in order", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({
    directory,
    modelBindings: {
      llm: {
        modelID: "vision-model",
        kind: "llm",
        inputModalities: ["text", "image"],
        capabilities: ["text", "vision", "streaming"],
        configDigest: "sha256:vision-model",
      },
    },
  })
  const events: Array<{ type: string; sessionID: string; sequence: number; data?: Record<string, unknown> }> = []
  const prompts: string[] = []
  const permissionRequests: ToolRequest[] = []

  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input.toolResults?.length ? "continuation" : input.text)
      if (input.toolResults?.length) {
        yield { type: "text", content: "文件内容已读取" }
        yield { type: "completed" }
        return
      }
      yield { type: "text", content: "我先读取文件" }
      yield { type: "tool-call", toolName: "read", toolInput: { path: "README.md" } }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "README 内容" }
    },
  }
  const permission: PermissionPort = {
    async evaluate(request) {
      permissionRequests.push(request)
      return "allow"
    },
  }
  const eventSink: EventSink = {
    async publish(event) {
      events.push(event)
    },
  }

  const loop = createNexumCodingLoop({ model, tool, permission, sessions, events: eventSink })
  const completed = await loop.run({ sessionID: session.sessionID, text: "请读取 README.md" })

  expect(completed.status).toBe("completed")
  expect(prompts).toEqual(["请读取 README.md", "continuation"])
  expect(events.filter((event) => event.type !== "run.phase").map((event) => event.type)).toEqual([
    "assistant.thinking",
    "model.attempt",
    "assistant.text",
    "tool.request",
    "tool.result",
    "assistant.thinking",
    "model.attempt",
    "assistant.text",
    "session.completed",
    "run.usage",
    "run.settled",
  ])
  expect(events.map((event) => event.sequence)).toEqual(Array.from({ length: events.length }, (_, index) => index + 1))
  const visibleEvents = events.filter((event) => event.type !== "run.phase")
  expect(visibleEvents[3]?.data).toMatchObject({ toolName: "read", input: { path: "README.md" } })
  expect(visibleEvents[4]?.data).toMatchObject({ ok: true, output: "README 内容" })
  expect(permissionRequests[0]).toMatchObject({ action: "read", resource: "README.md" })
})

test("puts a settlement continuation hint at the end of the model context", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-continuation-hint-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "原始任务" }])
  await sessions.setStatus(session.sessionID, "running")
  await sessions.setStatus(session.sessionID, "completed")
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt(input) {
        prompts.push(input)
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  const started = await loop.continueStart!(session.sessionID, {
    continuationHint: "子代理结算进度：已结算 8，完成 8，失败 0，取消/停止 0，进行中 0。",
  })

  expect(started.accepted).toBe(true)
  if (!started.accepted) throw new Error("继续执行未被接受")
  await started.promise
  expect(prompts[0]?.messages?.at(-1)).toEqual({
    role: "user",
    source: "runtime",
    sourceID: "runtime:continuation-hint",
    content: "子代理结算进度：已结算 8，完成 8，失败 0，取消/停止 0，进行中 0。",
  })
})

test("accepts a settlement continuation after an assistant terminal message", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-assistant-continuation-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [
    { role: "user", content: "原始任务" },
    { role: "assistant", content: "当前回合已完成，等待子任务" },
  ])
  await sessions.setStatus(session.sessionID, "running")
  await sessions.setStatus(session.sessionID, "completed")
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  const started = await loop.continueStart!(session.sessionID, {
    continuationHint: "子代理结算进度：已结算 1，完成 1，失败 0，取消/停止 0，进行中 0。",
  })

  expect(started.accepted).toBe(true)
  if (!started.accepted) throw new Error("继续执行未被接受")
  await started.promise
})

test("limits Plan mode tools and injects the current plan path", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-plan-tools-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, mode: "plan" })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    tools: [
      { name: "read", description: "read", parameters: {} },
      { name: "write", description: "write", parameters: {} },
      { name: "delete", description: "delete", parameters: {} },
      { name: "list", description: "list", parameters: {} },
      { name: "search", description: "search", parameters: {} },
      { name: "edit", description: "edit", parameters: {} },
      { name: "shell", description: "shell", parameters: {} },
      { name: "mcp__github", description: "mcp", parameters: {} },
      { name: "skill_registry", description: "skills", parameters: {} },
    ],
  }).run({ sessionID: session.sessionID, text: "制定实现计划" })

  expect(prompts[0]?.tools?.map((tool) => tool.name)).toEqual(["read", "write", "list", "search", "skill_registry"])
  const agentModeTemplate = await Bun.file(new URL("../src/prompts/agent-mode-plan.txt", import.meta.url)).text()
  expect(prompts[0]?.messages).toContainEqual({
    role: "system",
    content: agentModeTemplate.trim().replace("{{sessionID}}", session.sessionID),
    sourceID: "runtime:agent-mode",
  })
})

test("resolves the Session Tool catalog before each model request", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-session-tools-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const resolverCalls: string[] = []
  const globalTool: ModelToolDefinition = { name: "global", description: "global", parameters: {} }
  const sessionTool: ModelToolDefinition = { name: "session_tool", description: "session", parameters: {} }
  const newSessionTool: ModelToolDefinition = { name: "new_session_tool", description: "new", parameters: {} }
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      if (input.toolResults?.length) {
        yield { type: "completed" }
        return
      }
      yield { type: "tool-call", toolName: "session_tool", toolInput: {} }
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "done" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    tools: [globalTool],
    toolCatalog: {
      async resolve(input) {
        resolverCalls.push(input.sessionID)
        return resolverCalls.length === 1 ? [globalTool, sessionTool] : [globalTool, sessionTool, newSessionTool]
      },
    },
  }).run({ sessionID: session.sessionID, text: "调用 Session Tool" })

  expect(resolverCalls).toEqual([session.sessionID, session.sessionID])
  expect(prompts.map((prompt) => prompt.tools?.map((tool) => tool.name))).toEqual([
    ["global", "session_tool"],
    ["global", "session_tool", "new_session_tool"],
  ])
})

test("rejects a Plan mode business write before permission and tool execution", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-plan-restricted-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, mode: "plan" })
  let permissionCalls = 0
  let toolCalls = 0
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const model: ModelPort = {
    async *prompt(input) {
      if (input.toolResults?.length) {
        yield { type: "completed" }
        return
      }
      yield { type: "tool-call", toolName: "write", toolInput: { path: "src/index.ts", content: "危险修改" } }
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute() { toolCalls += 1; return { ok: true, output: "unexpected" } } },
    permission: { async evaluate() { permissionCalls += 1; return "allow" } },
    sessions,
    events: { async publish(event) { events.push({ type: event.type, data: event.data }) } },
  }).run({ sessionID: session.sessionID, text: "修改业务代码" })

  expect(permissionCalls).toBe(0)
  expect(toolCalls).toBe(0)
  expect(events).toContainEqual({
    type: "tool.result",
    data: {
      toolCallID: expect.any(String),
      ok: false,
      errorCode: "plan_mode_restricted",
      status: "failed",
      output: "Plan 模式禁止此工具操作；只能读取项目或写入 .nexum/plans/ 计划文件",
    },
  })
})

test("allows Plan mode writes under the plan directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-plan-file-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, mode: "plan" })
  const requests: ToolRequest[] = []
  const model: ModelPort = {
    async *prompt(input) {
      if (input.toolResults?.length) {
        yield { type: "completed" }
        return
      }
      yield { type: "tool-call", toolName: "write", toolInput: { path: `.nexum/plans/${session.sessionID}.md`, content: "计划" } }
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute(request) { requests.push(request); return { ok: true, output: "计划已保存" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  }).run({ sessionID: session.sessionID, text: "写入计划" })

  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({ action: "write", resource: `.nexum/plans/${session.sessionID}.md` })
})

test("publishes streamed reasoning without persisting it as visible assistant text", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-reasoning-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const messageStore = createInMemoryMessageStore()
  const model: ModelPort = {
    async *prompt() {
      yield { type: "reasoning", reasoningContent: "先检查部署环境。" }
      yield { type: "reasoning", reasoningContent: "再执行构建。" }
      yield { type: "text", content: "我会先检查环境。" }
      yield { type: "completed" }
    },
  }
  const eventSink: EventSink = {
    async publish(event) {
      events.push({ type: event.type, data: event.data })
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: eventSink,
    messageStore,
  })

  await loop.run({ sessionID: session.sessionID, text: "部署项目" })

  expect(events.filter((event) => event.type !== "run.phase").map((event) => event.type)).toEqual([
    "assistant.thinking",
    "model.attempt",
    "assistant.reasoning",
    "assistant.reasoning",
    "assistant.text",
    "session.completed",
    "run.usage",
    "run.settled",
  ])
  expect(events.filter((event) => event.type !== "run.phase")[2]?.data).toEqual({ content: "先检查部署环境。" })
  expect(await messageStore.load(session.sessionID)).toEqual([
    { role: "user", content: "部署项目" },
    { role: "assistant", content: "我会先检查环境。", reasoningContent: "先检查部署环境。再执行构建。" },
  ])
})

test("preserves the default delegation policy when a custom role prompt is configured", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-role-prompt-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "text", content: "好的，我会使用中文回答。" }
      yield { type: "completed" }
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    rolePrompt: {
      async get() {
        return { prompt: "思考和回答都必须使用中文。", source: "custom" as const }
      },
      async update(prompt) {
        return { prompt, source: "custom" as const }
      },
      async reset() {
        return { prompt: "默认", source: "default" as const }
      },
    },
  }).run({ sessionID: session.sessionID, text: "介绍一下这个项目" })

  expect(prompts[0]?.messages).toContainEqual(expect.objectContaining({
    role: "system",
    sourceID: "runtime:default-role",
    content: expect.stringContaining("## 五、subAgent 协作要求"),
  }))
  expect(prompts[0]?.messages).toContainEqual({
    role: "system",
    content: "思考和回答都必须使用中文。",
    sourceID: "runtime:custom-role",
  })
  expect(await messageStore.load(session.sessionID)).toEqual([
    { role: "user", content: "介绍一下这个项目" },
    { role: "assistant", content: "好的，我会使用中文回答。" },
  ])
})

test("re-reads the latest role prompt for a later Session run", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-role-prompt-latest-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let currentPrompt = "第一版角色提示词"
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const rolePrompt = {
    async get() {
      return { prompt: currentPrompt, source: "custom" as const }
    },
    async update(prompt: string) {
      currentPrompt = prompt
      return { prompt, source: "custom" as const }
    },
    async reset() {
      currentPrompt = "默认角色提示词"
      return { prompt: currentPrompt, source: "default" as const }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    rolePrompt,
  })

  await loop.run({ sessionID: session.sessionID, text: "第一轮" })
  currentPrompt = "第二版角色提示词"
  await loop.run({ sessionID: session.sessionID, text: "第二轮" })

  expect(prompts.map((input) => input.messages?.find((message) => message.role === "system" && message.sourceID === "runtime:custom-role")?.content)).toEqual([
    "第一版角色提示词",
    "第二版角色提示词",
  ])
  expect(prompts.every((input) => input.messages?.some((message) => message.role === "system" && message.sourceID === "runtime:default-role" && message.content.includes("## 五、subAgent 协作要求")))).toBe(true)
})

test("injects the Session prompt after the global role prompt without persisting either one", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-session-prompt-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, sessionPrompt: "第一版会话提示词" })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const rolePrompt = {
    async get() {
      return { prompt: "全局角色提示词", source: "custom" as const }
    },
    async update(prompt: string) {
      return { prompt, source: "custom" as const }
    },
    async reset() {
      return { prompt: "默认角色提示词", source: "default" as const }
    },
  }
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    rolePrompt,
  })

  await loop.run({ sessionID: session.sessionID, text: "第一轮" })
  await sessions.update(session.sessionID, { sessionPrompt: "第二版会话提示词" })
  await loop.run({ sessionID: session.sessionID, text: "第二轮" })

  expect(prompts.map((input) => input.messages
    ?.filter((message): message is Extract<ModelMessage, { readonly role: "system" }> =>
      message.role === "system" && (message.sourceID === "runtime:custom-role" || message.sourceID === "runtime:default-role" || message.sourceID === "session:prompt"))
    .map((message) => ({ sourceID: message.sourceID, content: message.content })))).toEqual([
    [
      { sourceID: "runtime:default-role", content: expect.stringContaining("## 五、subAgent 协作要求") },
      { sourceID: "runtime:custom-role", content: "全局角色提示词" },
      { sourceID: "session:prompt", content: "第一版会话提示词" },
    ],
    [
      { sourceID: "runtime:default-role", content: expect.stringContaining("## 五、subAgent 协作要求") },
      { sourceID: "runtime:custom-role", content: "全局角色提示词" },
      { sourceID: "session:prompt", content: "第二版会话提示词" },
    ],
  ])
  expect(await messageStore.load(session.sessionID)).toEqual([
    { role: "user", content: "第一轮" },
    { role: "user", content: "第二轮" },
  ])
})

test("publishes a thinking heartbeat while the model is silent", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-heartbeat-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const model: ModelPort = {
    async *prompt() {
      await Bun.sleep(20)
      yield { type: "completed" }
    },
  }
  const eventSink: EventSink = {
    async publish(event) {
      events.push({ type: event.type, data: event.data })
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: eventSink,
    thinkingHeartbeatMs: 5,
  }).run({ sessionID: session.sessionID, text: "等待模型" })

  const firstThinking = events.findIndex((event) => event.type === "assistant.thinking")
  const firstAttempt = events.findIndex((event) => event.type === "model.attempt")
  expect(firstThinking).toBeGreaterThanOrEqual(0)
  expect(firstThinking).toBeLessThan(firstAttempt)
  expect(events.at(-1)?.type).toBe("run.settled")
})

test("waits for an in-flight heartbeat publish before publishing terminal events", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-heartbeat-stop-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: string[] = []
  let markHeartbeatStarted!: () => void
  const heartbeatStarted = new Promise<void>((resolve) => {
    markHeartbeatStarted = resolve
  })
  let markModelCompleted!: () => void
  const modelCompleted = new Promise<void>((resolve) => {
    markModelCompleted = resolve
  })
  let releaseHeartbeat!: () => void
  const heartbeatReleased = new Promise<void>((resolve) => {
    releaseHeartbeat = resolve
  })
  const model: ModelPort = {
    async *prompt() {
      await Bun.sleep(20)
      markModelCompleted()
      yield { type: "completed" }
    },
  }
  const run = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: {
      async publish(event) {
        events.push(event.type)
        if (event.type !== "assistant.thinking" || event.data?.elapsedMs === 0) return
        markHeartbeatStarted()
        await heartbeatReleased
      },
    },
    thinkingHeartbeatMs: 5,
  }).run({ sessionID: session.sessionID, text: "等待心跳停止" })

  await heartbeatStarted
  await modelCompleted
  await Bun.sleep(0)
  expect(events).not.toContain("session.completed")
  releaseHeartbeat()
  await run

  const terminalIndex = events.indexOf("session.completed")
  expect(terminalIndex).toBeGreaterThanOrEqual(0)
  expect(events.slice(terminalIndex + 1)).not.toContain("assistant.thinking")
})

test("contains heartbeat publish failures while still settling the run", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-heartbeat-error-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: string[] = []
  const model: ModelPort = {
    async *prompt() {
      await Bun.sleep(10)
      yield { type: "completed" }
    },
  }

  const result = await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: {
      async publish(event) {
        events.push(event.type)
        if (event.type === "assistant.thinking" && event.data?.elapsedMs !== 0) throw new Error("heartbeat transport failed")
      },
    },
    thinkingHeartbeatMs: 1,
  }).run({ sessionID: session.sessionID, text: "心跳发布失败" })

  expect(result.status).toBe("completed")
  expect(events.at(-1)).toBe("run.settled")
})

test("keeps reasoning ordered across a tool boundary without mixing it into text events", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-reasoning-order-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      modelCalls += 1
      if (input.toolResults?.length) {
        yield { type: "reasoning", reasoningContent: "根据读取结果继续判断。" }
        yield { type: "text", content: "检查完成。" }
        yield { type: "completed" }
        return
      }
      yield { type: "reasoning", reasoningContent: "先读取 README。" }
      yield { type: "tool-call", toolCallID: "call_reasoning_order", toolName: "read", toolInput: { path: "README.md" } }
    },
  }

  await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "README 内容" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push({ type: event.type, data: event.data }) } },
    messageStore,
  }).run({ sessionID: session.sessionID, text: "检查 README" })

  expect(modelCalls).toBe(2)
  expect(withoutLanguageProfile(prompts[1]?.messages ?? [])).toEqual([
    { role: "user", content: "检查 README" },
    {
      role: "assistant",
      reasoningContent: "先读取 README。",
      toolCalls: [{ id: "call_reasoning_order", name: "read", input: { path: "README.md" } }],
    },
    { role: "tool", toolCallID: "call_reasoning_order", content: "README 内容" },
  ])
  expect(events.filter((event) => event.type !== "run.phase").map((event) => event.type)).toEqual([
    "assistant.thinking",
    "model.attempt",
    "assistant.reasoning",
    "tool.request",
    "tool.result",
    "assistant.thinking",
    "model.attempt",
    "assistant.reasoning",
    "assistant.text",
    "session.completed",
    "run.usage",
    "run.settled",
  ])
  expect(events.filter((event) => event.type !== "run.phase")[2]?.data).toEqual({ content: "先读取 README。" })
  expect(events.filter((event) => event.type !== "run.phase")[3]?.data).toMatchObject({
    toolCallID: "call_reasoning_order",
    toolName: "read",
    input: { path: "README.md" },
  })
  expect(events.filter((event) => event.type !== "run.phase")[4]?.data).toMatchObject({ toolCallID: "call_reasoning_order", ok: true, output: "README 内容" })
  const visibleReasoningEvents = events.filter((event) => event.type !== "run.phase")
  expect(visibleReasoningEvents[7]?.data).toEqual({ content: "根据读取结果继续判断。" })
  expect(visibleReasoningEvents[8]?.data).toEqual({ content: "检查完成。" })
  expect(await messageStore.load(session.sessionID)).toEqual([
    { role: "user", content: "检查 README" },
    {
      role: "assistant",
      reasoningContent: "先读取 README。",
      toolCalls: [{ id: "call_reasoning_order", name: "read", input: { path: "README.md" } }],
    },
    { role: "tool", toolCallID: "call_reasoning_order", content: "README 内容" },
    { role: "assistant", content: "检查完成。", reasoningContent: "根据读取结果继续判断。" },
  ])
})

test("continues the model conversation with the assistant tool call and tool result", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-conversation-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let callCount = 0

  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      callCount += 1
      if (callCount === 1) {
        yield {
          type: "tool-call",
          toolCallID: "call_read_001",
          toolName: "read",
          toolInput: { path: "README.md" },
        }
        return
      }
      yield { type: "completed" }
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
  const events: EventSink = { async publish() {} }

  await createNexumCodingLoop({ model, tool, permission, sessions, events }).run({
    sessionID: session.sessionID,
    text: "请读取 README.md",
  })

  expect(withoutLanguageProfile(prompts[1]?.messages ?? [])).toEqual([
    { role: "user", content: "请读取 README.md" },
    {
      role: "assistant",
      toolCalls: [{ id: "call_read_001", name: "read", input: { path: "README.md" } }],
    },
    { role: "tool", toolCallID: "call_read_001", content: "README 内容" },
  ])
})

test("rejects a second run while the first run is active", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-concurrent-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  let releaseFirstRun = () => {}
  let markFirstRunStarted = () => {}
  const firstRunStarted = new Promise<void>((resolve) => {
    markFirstRunStarted = resolve
  })
  const firstRunGate = new Promise<void>((resolve) => {
    releaseFirstRun = resolve
  })
  let calls = 0
  const model: ModelPort = {
    async *prompt() {
      calls += 1
      if (calls === 1) {
        markFirstRunStarted()
        await firstRunGate
      }
      yield { type: "completed" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const events: EventSink = { async publish() {} }
  const loop = createNexumCodingLoop({ model, tool, permission, sessions, events })

  const firstRun = loop.run({ sessionID: session.sessionID, text: "第一轮" })
  await firstRunStarted
  const secondRun = loop.run({ sessionID: session.sessionID, text: "第二轮" })

  await expect(secondRun).rejects.toMatchObject({ code: "session_busy" })
  releaseFirstRun()
  await firstRun
})

test("runs a completed session again with a fresh prompt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-restart-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: string[] = []
  const events: Array<{ type: string }> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input.text)
      yield { type: "text", content: input.text }
      yield { type: "completed" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const eventSink: EventSink = {
    async publish(event) {
      events.push({ type: event.type })
    },
  }
  const loop = createNexumCodingLoop({ model, tool, permission, sessions, events: eventSink })

  await loop.run({ sessionID: session.sessionID, text: "第一轮任务" })
  await loop.run({ sessionID: session.sessionID, text: "第二轮任务" })

  expect(prompts).toEqual(["第一轮任务", "第二轮任务"])
  expect(events.filter((event) => event.type === "session.completed")).toHaveLength(2)
  expect((await sessions.get(session.sessionID))?.status).toBe("completed")
})

test("executes every tool call in one assistant response before continuing", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-multi-tool-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const executedTools: string[] = []

  const model: ModelPort = {
    async *prompt(input) {
      if (!input.messages?.some((message) => message.role === "tool")) {
        yield {
          type: "tool-call",
          toolCalls: [
            { id: "call_read_001", name: "read", input: { path: "README.md" } },
            { id: "call_read_002", name: "read", input: { path: "package.json" } },
          ],
        } as never
        return
      }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute(request) {
      executedTools.push(request.toolName)
      return { ok: true, output: request.resource }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const events: EventSink = { async publish() {} }

  await createNexumCodingLoop({ model, tool, permission, sessions, events }).run({
    sessionID: session.sessionID,
    text: "请读取两个文件",
  })

  expect(executedTools).toEqual(["read", "read"])
})

test("durably closes a failed tool batch before a goal Session can recover", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-tool-batch-recovery-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, goalMode: true })
  const messageStore = createInMemoryMessageStore()
  let executed = 0
  const model: ModelPort = {
    async *prompt() {
      yield {
        type: "tool-call",
        toolCalls: [
          { id: "call_batch_001", name: "read", input: { path: "first.txt" } },
          { id: "call_batch_002", name: "read", input: { path: "second.txt" } },
          { id: "call_batch_003", name: "read", input: { path: "third.txt" } },
        ],
      } as never
      return
    },
  }
  const loop = createNexumCodingLoop({
    model,
    messageStore,
    tool: {
      async execute() {
        executed += 1
        if (executed === 1) return { ok: true, output: "first result" }
        throw new Error("second tool failed")
      },
    },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "执行一批读取" })).rejects.toThrow("second tool failed")

  expect(await messageStore.load(session.sessionID)).toEqual([
    { role: "user", content: "执行一批读取" },
    {
      role: "assistant",
      toolCalls: [
        { id: "call_batch_001", name: "read", input: { path: "first.txt" } },
        { id: "call_batch_002", name: "read", input: { path: "second.txt" } },
        { id: "call_batch_003", name: "read", input: { path: "third.txt" } },
      ],
    },
    { role: "tool", toolCallID: "call_batch_001", content: "first result" },
    { role: "tool", toolCallID: "call_batch_002", content: "Coding Loop 执行失败" },
    { role: "tool", toolCallID: "call_batch_003", content: "工具执行因同一批次前序失败而未执行" },
  ])
})

test("includes the previous user and assistant turns in the next run of the same session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-history-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "text", content: `回复:${input.text}` }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const events: EventSink = { async publish() {} }
  const loop = createNexumCodingLoop({ model, tool, permission, sessions, events })

  await loop.run({ sessionID: session.sessionID, text: "第一轮任务" })
  await loop.run({ sessionID: session.sessionID, text: "第二轮任务" })

  expect(prompts).toHaveLength(2)
  expect(withoutLanguageProfile(prompts[1]?.messages ?? [])).toEqual([
    { role: "user", content: "第一轮任务" },
    { role: "assistant", content: "回复:第一轮任务" },
    { role: "user", content: "第二轮任务" },
  ])
})

test("deduplicates skill and project context system messages across runs and persists only canonical history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-context-dedup-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "text", content: `回复:${input.text}` }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const events: EventSink = { async publish() {} }
  const skills = {
    async resolve() {
      return {
        skills: [],
        systemMessages: [
          {
            role: "system" as const,
            content: '<skill_content id="known-skill">只允许使用 Nexum API</skill_content>',
            sourceID: "skill:known-skill",
          },
        ],
      }
    },
  }
  const projectContext = createNexumProjectContextPort({
    sources: [{ sourceID: "instruction:project", kind: "instruction", path: "AGENTS.md" }],
    readFile: async () => "必须先读取项目规范",
  })
  const loop = createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions,
    events,
    messageStore,
    skills,
    projectContext,
  })

  await loop.run({ sessionID: session.sessionID, text: "执行 @known-skill 第一轮" })
  await loop.run({ sessionID: session.sessionID, text: "执行 @known-skill 第二轮" })

  const systemSourceIDs =
    prompts[1]?.messages?.flatMap((message) =>
      message.role === "system" && message.sourceID ? [message.sourceID] : [],
    ) ?? []
  expect(systemSourceIDs.filter((sourceID) => !["runtime:language-profile", "runtime:product-context"].includes(sourceID))).toEqual(["skill:known-skill", "instruction:project"])
  expect(new Set(systemSourceIDs).size).toBe(systemSourceIDs.length)
  expect(await messageStore.load(session.sessionID)).toEqual([
    { role: "user", content: "执行 @known-skill 第一轮" },
    { role: "assistant", content: "回复:执行 @known-skill 第一轮" },
    { role: "user", content: "执行 @known-skill 第二轮" },
    { role: "assistant", content: "回复:执行 @known-skill 第二轮" },
  ])
})

test("loads history written by an earlier loop from the same file message store", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-file-store-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createFileMessageStore({ filePath: join(directory, "messages.json") })
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const events: EventSink = { async publish() {} }

  const firstModel: ModelPort = {
    async *prompt() {
      yield { type: "text", content: "第一轮回复" }
      yield { type: "completed" }
    },
  }
  await createNexumCodingLoop({ model: firstModel, tool, permission, sessions, events, messageStore }).run({
    sessionID: session.sessionID,
    text: "第一轮任务",
  })

  const secondPrompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const secondModel: ModelPort = {
    async *prompt(input) {
      secondPrompts.push(input)
      yield { type: "completed" }
    },
  }
  await createNexumCodingLoop({ model: secondModel, tool, permission, sessions, events, messageStore }).run({
    sessionID: session.sessionID,
    text: "第二轮任务",
  })

  expect(withoutLanguageProfile(secondPrompts[0]?.messages ?? [])).toEqual([
    { role: "user", content: "第一轮任务" },
    { role: "assistant", content: "第一轮回复" },
    { role: "user", content: "第二轮任务" },
  ])
})

test("preserves a runtime settlement appended while the loop persists canonical history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-settlement-race-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const settlement: ModelMessage = {
    role: "user",
    source: "runtime",
    sourceID: "runtime:subagent-settlement:child-001",
    content: "子代理已完成：后端测试全部通过",
  }
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "text", content: "主代理已完成当前步骤" }
        await messageStore.append?.(session.sessionID, settlement)
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
  })

  await loop.run({ sessionID: session.sessionID, text: "等待子代理结算" })

  expect(await messageStore.load(session.sessionID)).toContainEqual(settlement)
})

test("persists reasoning content together with assistant tool calls", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-reasoning-history-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const filePath = join(directory, "messages.json")
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const tool: ToolPort = { async execute() { return { ok: true, output: "README 内容" } } }
  const events: EventSink = { async publish() {} }
  const firstModel: ModelPort = {
    async *prompt(input) {
      if (input.messages?.some((message) => message.role === "tool")) {
        yield { type: "completed" }
        return
      }
      yield {
        type: "tool-call",
        reasoningContent: "先读取 README 再回答",
        toolCallID: "call_reasoning_001",
        toolName: "read",
        toolInput: { path: "README.md" },
      }
    },
  }
  await createNexumCodingLoop({
    model: firstModel,
    tool,
    permission,
    sessions,
    events,
    messageStore: createFileMessageStore({ filePath }),
  }).run({ sessionID: session.sessionID, text: "请读取 README.md" })

  const secondPrompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const secondModel: ModelPort = {
    async *prompt(input) {
      secondPrompts.push(input)
      yield { type: "completed" }
    },
  }
  await createNexumCodingLoop({
    model: secondModel,
    tool,
    permission,
    sessions,
    events,
    messageStore: createFileMessageStore({ filePath }),
  }).run({ sessionID: session.sessionID, text: "继续回答" })

  expect(withoutLanguageProfile(secondPrompts[0]?.messages ?? [])).toEqual([
    { role: "user", content: "请读取 README.md" },
    {
      role: "assistant",
      reasoningContent: "先读取 README 再回答",
      toolCalls: [{ id: "call_reasoning_001", name: "read", input: { path: "README.md" } }],
    },
    { role: "tool", toolCallID: "call_reasoning_001", content: "README 内容" },
    { role: "user", content: "继续回答" },
  ])
})

test("does not fail a long tool chain at an arbitrary sixteen-step boundary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-long-chain-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      const toolResults = input.messages?.filter((message) => message.role === "tool").length ?? 0
      if (toolResults < 17) {
        yield {
          type: "tool-call",
          toolCallID: `call_long_${toolResults + 1}`,
          toolName: "read",
          toolInput: { path: `file-${toolResults + 1}.txt` },
        }
        return
      }
      yield { type: "text", content: "长任务已完成" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "已读取" } } }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const events: EventSink = { async publish() {} }

  const result = await createNexumCodingLoop({ model, tool, permission, sessions, events }).run({
    sessionID: session.sessionID,
    text: "完成长任务",
  })

  expect(result.status).toBe("completed")
  expect(modelCalls).toBe(18)
})

test("uses a configured step limit to request a tool-free graceful summary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-step-limit-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      if (prompts.length === 1) {
        yield { type: "tool-call", toolCallID: "call_limit_001", toolName: "read", toolInput: { path: "a.txt" } }
        return
      }
      yield { type: "text", content: "已到达步骤预算，任务已安全收尾。" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "内容" } } }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const events: EventSink = { async publish() {} }

  const result = await createNexumCodingLoop({ model, tool, permission, sessions, events, maxSteps: 1 }).run({
    sessionID: session.sessionID,
    text: "执行任务",
  })

  expect(result.status).toBe("completed")
  expect(prompts[1]?.tools).toEqual([])
  const maxStepsPrompt = await Bun.file(new URL("../src/prompts/max-steps.txt", import.meta.url)).text()
  expect(prompts[1]?.text).toBe(maxStepsPrompt.trim())
  expect(prompts[1]?.messages?.at(-1)).toMatchObject({ role: "user" })
})

test("retries a temporarily unavailable model before failing the session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-retry-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  let attempts = 0
  const eventTypes: string[] = []
  const model: ModelPort = {
    async *prompt() {
      attempts += 1
      if (attempts === 1) throw new NexumModelError("unavailable", "模型服务临时不可用")
      yield { type: "text", content: "重试成功" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "unused" } } }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const events: EventSink = { async publish(event) { eventTypes.push(event.type) } }

  const result = await createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions,
    events,
    maxModelRetries: 1,
    retryDelayMs: 0,
  }).run({ sessionID: session.sessionID, text: "重试任务" })

  expect(result.status).toBe("completed")
  expect(attempts).toBe(2)
  expect(eventTypes).toContain("model.retry")
})

test("publishes safe runtime phases around a model response", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-runtime-phase-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const phases: Array<Record<string, unknown>> = []
  const eventTypes: string[] = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "text", content: "阶段可见" }
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { eventTypes.push(event.type); if (event.type === "run.phase") phases.push(event.data ?? {}) } },
  })

  await loop.run({ sessionID: session.sessionID, text: "展示执行阶段" })

  expect(phases.map((data) => data.phase)).toEqual(["preparing", "waiting_model", "streaming_text", "settling"])
  phases.forEach((data) => expect(data.executionID).toEqual(expect.any(String)))
  expect(phases.some((data) => "input" in data || "content" in data)).toBe(false)
  expect(eventTypes.indexOf("run.phase")).toBeLessThan(eventTypes.indexOf("session.completed"))
})

test("compacts the current prompt before retrying a transport failure", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-retry-compaction-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, Array.from({ length: 8 }, (_, index) => ({
    role: "user" as const,
    content: `历史消息 ${index} `.repeat(500),
  })))
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const eventTypes: string[] = []
  let attempts = 0
  let compactCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      attempts += 1
      if (attempts === 1) throw new NexumModelError("network_error", "模型流读取失败")
      yield { type: "text", content: "压缩后重试成功" }
      yield { type: "completed" }
    },
  }
  const result = await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    messageStore,
    events: { async publish(event) { eventTypes.push(event.type) } },
    contextCompaction: {
      async compact(input) {
        compactCalls += 1
        return { summary: "历史摘要", recentMessages: [], context: [] }
      },
    },
    compactionKeepRecent: 1,
    maxModelRetries: 1,
    retryDelayMs: 0,
  }).run({ sessionID: session.sessionID, text: "继续任务" })

  expect(result.status).toBe("completed")
  expect(attempts).toBe(2)
  expect(compactCalls).toBe(1)
  const promptSize = (input: Parameters<ModelPort["prompt"]>[0] | undefined) =>
    input?.messages?.reduce((size, message) => size + (typeof message.content === "string" ? message.content.length : 0), 0) ?? 0
  expect(promptSize(prompts[1])).toBeLessThan(promptSize(prompts[0]))
  expect(eventTypes.filter((type) => type !== "run.phase")).toEqual([
    "assistant.thinking",
    "model.attempt",
    "context.compaction.started",
    "context.compaction.completed",
    "model.retry",
    "model.attempt",
    "assistant.text",
    "session.completed",
    "run.usage",
    "run.settled",
  ])
})

test("publishes safe transport diagnostics for a model network failure", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-network-diagnostics-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const model: ModelPort = {
    async *prompt() {
      throw new NexumModelError("network_error", "fetch failed", {
        phase: "fetch",
        errorName: "TypeError",
        requestBytes: 2048,
        providerRequestID: "req-safe-001",
      })
    },
  }

  await expect(createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push({ type: event.type, data: event.data }) } },
    maxModelRetries: 0,
  }).run({ sessionID: session.sessionID, text: "诊断网络错误" })).rejects.toBeInstanceOf(NexumModelError)

  const failure = events.find((event) => event.type === "session.failed")
  expect(failure?.data).toMatchObject({
    message: "模型网络错误",
    modelDiagnostics: {
      phase: "fetch",
      errorName: "TypeError",
      requestBytes: 2048,
      providerRequestID: "req-safe-001",
    },
  })
})

test("keeps the full tool result in history while limiting the model-visible result", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-tool-result-budget-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const fullOutput = "完整工具结果 ".repeat(500)
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      if (prompts.length === 1) {
        yield { type: "tool-call", toolName: "read", toolInput: {} }
        return
      }
      yield { type: "completed" }
    },
  }

  const result = await createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: fullOutput } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    messageStore,
    events: { async publish() {} },
    singleToolResultTokenLimit: 12,
  }).run({ sessionID: session.sessionID, text: "读取内容" })

  const visibleResult = prompts[1]?.messages?.find((message) => message.role === "tool")
  const durableResult = (await messageStore.load(session.sessionID)).find((message) => message.role === "tool")
  expect(result.status).toBe("completed")
  expect(visibleResult?.content).toContain("结果已截断")
  expect(durableResult?.content).toBe(fullOutput)
})

test("caps provider retry-after metadata and exposes the classified error", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-retry-after-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  let attempts = 0
  const retryEvents: Array<Record<string, unknown>> = []
  const model: ModelPort = {
    async *prompt() {
      attempts += 1
      if (attempts === 1) {
        throw new NexumModelError("rate_limited", "请求过于频繁", { retryAfterMs: 10_000 })
      }
      yield { type: "text", content: "限流后成功" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const events: EventSink = {
    async publish(event) {
      if (event.type === "model.retry") retryEvents.push(event.data ?? {})
    },
  }

  const result = await createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions,
    events,
    maxModelRetries: 1,
    retryDelayMs: 0,
    maxRetryDelayMs: 5,
  }).run({ sessionID: session.sessionID, text: "限流任务" })

  expect(result.status).toBe("completed")
  expect(attempts).toBe(2)
  expect(retryEvents).toEqual([{
    attempt: 1,
    maxRetries: 1,
    delayMs: 5,
    errorCode: "rate_limited",
    modelDiagnostics: { retryAfterMs: 10_000 },
    willRetry: true,
  }])
})

test("does not retry a permanent model request error", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-no-retry-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  let attempts = 0
  const model: ModelPort = {
    async *prompt() {
      attempts += 1
      throw new NexumModelError("invalid_request", "模型请求参数无效")
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "unused" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const events: EventSink = { async publish() {} }

  await expect(
    createNexumCodingLoop({
      model,
      tool,
      permission,
      sessions,
      events,
      maxModelRetries: 3,
      retryDelayMs: 0,
    }).run({ sessionID: session.sessionID, text: "无效请求" }),
  ).rejects.toThrow("模型请求参数无效")

  expect(attempts).toBe(1)
})

test("compacts and resumes when the model reports context overflow", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-overflow-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, sessionPrompt: "压缩期间保持不变的会话提示词" })
  let modelCalls = 0
  let compactCalls = 0
  const eventTypes: string[] = []
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      prompts.push(input)
      if (modelCalls === 1) throw new NexumModelError("context_overflow", "上下文长度超限")
      yield { type: "text", content: "压缩后继续完成" }
      yield { type: "completed" }
    },
  }
  const compaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      return { summary: "历史摘要", recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "unused" } } }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const events: EventSink = { async publish(event) { eventTypes.push(event.type) } }

  const result = await createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions,
    events,
    contextCompaction: compaction,
  }).run({ sessionID: session.sessionID, text: "超长上下文任务" })

  expect(result.status).toBe("completed")
  expect(modelCalls).toBe(2)
  expect(compactCalls).toBe(1)
  expect(prompts.map((input) => input.messages?.find((message) => message.role === "system" && "sourceID" in message && message.sourceID === "session:prompt"))).toEqual([
    { role: "system", content: "压缩期间保持不变的会话提示词", sourceID: "session:prompt" },
    { role: "system", content: "压缩期间保持不变的会话提示词", sourceID: "session:prompt" },
  ])
  expect(eventTypes.filter((type) => type !== "run.phase")).toEqual([
    "assistant.thinking",
    "model.attempt",
    "context.compaction.started",
    "context.compaction.completed",
    "assistant.thinking",
    "model.attempt",
    "assistant.text",
    "session.completed",
    "run.usage",
    "run.settled",
  ])
})

test("continues a model response truncated by the output limit", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-loop-output-limit-"))
  temporaryDirectories.push(directory)
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      if (prompts.length === 1) {
        yield { type: "text", content: "回答前半" }
        yield { type: "completed", finishReason: "length" }
        return
      }
      yield { type: "text", content: "回答后半" }
      yield { type: "completed", finishReason: "stop" }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "unused" } } }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const events: EventSink = { async publish() {} }

  const result = await createNexumCodingLoop({ model, tool, permission, sessions, events }).run({
    sessionID: session.sessionID,
    text: "完整回答这个问题",
  })

  expect(result.status).toBe("completed")
  expect(prompts).toHaveLength(2)
  expect(prompts[1]?.messages).toContainEqual({ role: "assistant", content: "回答前半" })
  const continuationPrompt = await Bun.file(new URL("../src/prompts/output-continuation.txt", import.meta.url)).text()
  expect(prompts[1]?.messages?.at(-1)).toEqual({ role: "user", content: continuationPrompt.trim() })
})
