import { expect, test } from "bun:test"
import {
  estimateNexumContextTokens,
  resolveNexumOutputTokenBudget,
  resolveNexumCompactionThreshold,
  resolveNexumContextTokenEstimator,
  type ModelPrompt,
  type NexumContextTokenEstimate,
} from "../src/index.ts"

const basePrompt: ModelPrompt = {
  sessionID: "session-1",
  text: "请继续处理任务",
  messages: [
    { role: "system", content: "系统约束" },
    { role: "user", content: "读取文件" },
    {
      role: "assistant",
      reasoningContent: "先检查工具参数",
      toolCalls: [{ id: "call-1", name: "read", input: { path: "README.md" } }],
    },
    { role: "tool", toolCallID: "call-1", content: "文件内容" },
  ],
  tools: [{ name: "read", description: "读取文件", parameters: { type: "object", properties: { path: { type: "string" } } } }],
  toolChoice: "auto",
}

test("estimates every model-visible prompt component with bounded diagnostics", () => {
  const estimate = estimateNexumContextTokens({
    ...basePrompt,
    messages: basePrompt.messages?.map((message) =>
      message.role === "user"
        ? { ...message, attachments: [{ name: "diagram.png", mime: "image/png", base64: "AQID" }] }
        : message,
    ),
    toolResults: [{ ok: true, output: "工具结果", toolCallID: "call-1" }],
  })

  expect(estimate.source).toBe("heuristic")
  expect(estimate.confidence).toBe("conservative")
  expect(estimate.inputTokens).toBeGreaterThan(0)
  expect(estimate.breakdown.messages).toBeGreaterThan(0)
  expect(estimate.breakdown.reasoning).toBeGreaterThan(0)
  expect(estimate.breakdown.toolCalls).toBeGreaterThan(0)
  expect(estimate.breakdown.toolResults).toBeGreaterThan(0)
  expect(estimate.breakdown.tools).toBeGreaterThan(0)
  expect(estimate.breakdown.attachments).toBeGreaterThan(0)
  expect(estimate.breakdown.toolChoice).toBeGreaterThan(0)
  expect(estimate.breakdown.protocolOverhead).toBeGreaterThan(0)
  expect(estimate.inputTokens).toBe(Object.values(estimate.breakdown).reduce((sum, value) => sum + value, 0))
})

test("removing prompt components reduces the corresponding estimate dimensions", () => {
  const complete = estimateNexumContextTokens({
    ...basePrompt,
    attachments: [{ name: "diagram.png", mime: "image/png", base64: "AQID" }],
  })
  const withoutReasoning = estimateNexumContextTokens({
    ...basePrompt,
    messages: basePrompt.messages?.map((message) => message.role === "assistant" ? { ...message, reasoningContent: "" } : message),
  })
  const withoutTool = estimateNexumContextTokens({
    ...basePrompt,
    messages: basePrompt.messages?.filter((message) => message.role !== "tool").map((message) => message.role === "assistant" ? { ...message, toolCalls: [] } : message),
    tools: undefined,
    toolChoice: undefined,
  })

  expect(withoutReasoning.breakdown.reasoning).toBeLessThan(complete.breakdown.reasoning)
  expect(withoutReasoning.inputTokens).toBeLessThan(complete.inputTokens)
  expect(withoutTool.breakdown.toolCalls).toBeLessThan(complete.breakdown.toolCalls)
  expect(withoutTool.breakdown.toolResults).toBeLessThan(complete.breakdown.toolResults)
  expect(withoutTool.breakdown.tools).toBeLessThan(complete.breakdown.tools)
  expect(withoutTool.breakdown.toolChoice).toBeLessThan(complete.breakdown.toolChoice)
})

test("does not count image base64 linearly", () => {
  const short = estimateNexumContextTokens({
    sessionID: "session-1",
    text: "图片",
    attachments: [{ name: "image.png", mime: "image/png", base64: "A".repeat(8) }],
  })
  const large = estimateNexumContextTokens({
    sessionID: "session-1",
    text: "图片",
    attachments: [{ name: "image.png", mime: "image/png", base64: "A".repeat(80_000) }],
  })

  expect(large.breakdown.attachments).toBe(short.breakdown.attachments)
  expect(large.inputTokens - short.inputTokens).toBeLessThan(3)
})

test("counts top-level tool results when messages are omitted", () => {
  const estimate = estimateNexumContextTokens({
    sessionID: "session-1",
    text: "继续执行",
    toolResults: [{ ok: true, output: "工具输出", toolCallID: "call-1" }],
  })

  expect(estimate.breakdown.toolResults).toBeGreaterThan(0)
})

test("does not double count fields ignored by the explicit message serializer", () => {
  const withoutIgnoredFields = estimateNexumContextTokens(basePrompt)
  const withIgnoredFields = estimateNexumContextTokens({
    ...basePrompt,
    attachments: [{ name: "ignored.png", mime: "image/png", base64: "A".repeat(80_000) }],
    toolResults: [{ ok: true, output: "ignored tool result".repeat(100), toolCallID: "ignored" }],
  })

  expect(withIgnoredFields).toEqual(withoutIgnoredFields)
})

test("returns a stable result for the same prompt", () => {
  const first: NexumContextTokenEstimate = estimateNexumContextTokens(basePrompt)
  const second = estimateNexumContextTokens(basePrompt)

  expect(second).toEqual(first)
})

test("uses the protocol default tool choice and falls back after estimator failure", () => {
  const estimate = estimateNexumContextTokens({
    sessionID: "session-1",
    text: "使用工具",
    tools: [{ name: "read", description: "读取文件", parameters: { type: "object" } }],
  })
  const fallback = resolveNexumContextTokenEstimator(() => {
    throw new Error("本地 estimator 暂时不可用")
  })({ sessionID: "session-1", text: "fallback" })

  expect(estimate.breakdown.toolChoice).toBeGreaterThan(0)
  expect(fallback.source).toBe("heuristic")
  expect(fallback.inputTokens).toBeGreaterThan(0)
})

test("derives the compaction threshold from context capacity and output reserve", () => {
  expect(resolveNexumCompactionThreshold({ contextWindow: 16_000 })).toBe(10_240)
  expect(resolveNexumCompactionThreshold({ contextWindow: 32_000, maxOutputTokens: 4_000 })).toBe(22_400)
})

test("uses the 256K fallback capacity and preserves explicit overrides", () => {
  expect(resolveNexumCompactionThreshold({})).toBe(143_360)
  expect(resolveNexumCompactionThreshold({ contextWindow: 0 })).toBe(143_360)
  expect(resolveNexumCompactionThreshold({ contextWindow: 16_000, explicitThreshold: 4_096 })).toBe(4_096)
  expect(resolveNexumCompactionThreshold({ explicitThreshold: 0 })).toBeUndefined()
})

test("bounds output locally when capacity metadata is incomplete", () => {
  expect(resolveNexumOutputTokenBudget({ inputTokens: 20_000 })).toBe(76_800)
  expect(resolveNexumOutputTokenBudget({ inputTokens: 230_000 })).toBe(26_000)
  expect(resolveNexumOutputTokenBudget({ contextWindow: 128_000, inputTokens: 20_000, safetyReserve: 2_000 })).toBe(106_000)
  expect(resolveNexumOutputTokenBudget({ contextWindow: 1_000_000, maxOutputTokens: 384_000, inputTokens: 100_000 })).toBe(128_000)
  expect(resolveNexumOutputTokenBudget({ contextWindow: 1_000_000, inputTokens: 100_000, globalMaxOutputTokens: 128_000 })).toBe(128_000)
  expect(resolveNexumOutputTokenBudget({ contextWindow: 10, inputTokens: 10 })).toBeUndefined()
})
