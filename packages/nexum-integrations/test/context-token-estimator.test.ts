import { expect, test } from "bun:test"
import type { ModelPrompt, NexumModelConfigStore } from "@nexum/core"
import {
  createChatCompletionsProtocol,
  createDeepSeekMessagesProfile,
  createMessagesProtocol,
  createResponsesProtocol,
} from "../src/index.ts"

const prompt: ModelPrompt = {
  sessionID: "session-1",
  text: "继续处理",
  messages: [
    { role: "system", content: "系统规则" },
    { role: "user", content: "读取文件" },
    {
      role: "assistant",
      reasoningContent: "先检查参数",
      toolCalls: [{ id: "call-1", name: "read", input: { path: "README.md" } }],
    },
    { role: "tool", toolCallID: "call-1", content: "文件内容" },
  ],
  tools: [{ name: "read", description: "读取文件", parameters: { type: "object", properties: { path: { type: "string" } } } }],
  toolChoice: "auto",
}

const protocols = [
  ["chat-completions", createChatCompletionsProtocol()],
  ["responses", createResponsesProtocol()],
  ["messages", createMessagesProtocol(createDeepSeekMessagesProfile())],
] as const

test("all protocol estimators are local, synchronous, and serializer-aware", () => {
  for (const [, protocol] of protocols) {
    const estimate = protocol.estimateContextTokens?.(prompt)
    expect(estimate).toMatchObject({ source: "protocol", confidence: "conservative" })
    expect(estimate?.inputTokens).toBeGreaterThan(0)
    expect(estimate?.breakdown.messages).toBeGreaterThan(0)
    expect(estimate?.breakdown.reasoning).toBeGreaterThan(0)
    expect(estimate?.breakdown.toolCalls).toBeGreaterThan(0)
    expect(estimate?.breakdown.toolResults).toBeGreaterThan(0)
    expect(estimate?.breakdown.tools).toBeGreaterThan(0)
    expect(estimate?.breakdown.protocolOverhead).toBeGreaterThan(0)
    expect(protocol.id).toBeDefined()
  }
})

test("protocol estimators do not count inline image base64 linearly", () => {
  const short: ModelPrompt = { ...prompt, messages: undefined, attachments: [{ name: "image.png", mime: "image/png", base64: "A".repeat(8) }] }
  const large: ModelPrompt = { ...short, attachments: [{ name: "image.png", mime: "image/png", base64: "A".repeat(80_000) }] }

  for (const [, protocol] of protocols) {
    const shortEstimate = protocol.estimateContextTokens?.(short)
    const largeEstimate = protocol.estimateContextTokens?.(large)
    expect(largeEstimate?.breakdown.attachments).toBe(shortEstimate?.breakdown.attachments)
    expect((largeEstimate?.inputTokens ?? 0) - (shortEstimate?.inputTokens ?? 0)).toBeLessThan(3)
  }
})

test("model ports expose the same local estimator without invoking fetch", () => {
  let fetchCalls = 0
  const fetch = async () => {
    fetchCalls += 1
    throw new Error("token estimation must not call fetch")
  }

  const config = {} as NexumModelConfigStore
  const chat = createChatCompletionsProtocol().createModelPort({ config, fetch })
  const responses = createResponsesProtocol().createModelPort({ config, fetch })
  const messages = createMessagesProtocol(createDeepSeekMessagesProfile()).createModelPort({ config, fetch })

  expect(chat.estimateContextTokens?.(prompt).source).toBe("protocol")
  expect(responses.estimateContextTokens?.(prompt).source).toBe("protocol")
  expect(messages.estimateContextTokens?.(prompt).source).toBe("protocol")
  expect(fetchCalls).toBe(0)
})
