import { expect, test } from "bun:test"
import { canOfferContinue, resolveChatPromptAdmission, shouldSuppressThinkingHeartbeat } from "../src/chat-surface.tsx"
import { shouldApplyChatStatusEvent } from "../src/chat-status.ts"

test("routes active runs to steer unless the user asks for a read-only status", () => {
  expect(resolveChatPromptAdmission("running")).toBe("steer")
  expect(resolveChatPromptAdmission("retrying")).toBe("steer")
  expect(resolveChatPromptAdmission("running", "现在任务执行到哪里了")).toBe("status_query")
  expect(resolveChatPromptAdmission("running", "what is the current progress?")).toBe("status_query")
  expect(resolveChatPromptAdmission("running", "改成只检查后端")).toBe("steer")
  expect(resolveChatPromptAdmission("running", "当前任务改成只检查后端")).toBe("steer")
  expect(resolveChatPromptAdmission("idle")).toBe("prompt")
  expect(resolveChatPromptAdmission("completed")).toBe("prompt")
  expect(resolveChatPromptAdmission("awaiting permission")).toBe("blocked")
  expect(resolveChatPromptAdmission("awaiting question")).toBe("blocked")
  expect(resolveChatPromptAdmission("recovering")).toBe("blocked")
  expect(resolveChatPromptAdmission("no session")).toBe("blocked")
})

test("does not let late non-terminal events resurrect a terminal session", () => {
  expect(shouldApplyChatStatusEvent("completed", "assistant.thinking")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "assistant.reasoning")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "assistant.text")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "tool.request")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "tool.result")).toBe(false)
  expect(shouldApplyChatStatusEvent("cancelled", "tool.result")).toBe(false)
  expect(shouldApplyChatStatusEvent("failed", "assistant.thinking")).toBe(false)
  expect(shouldApplyChatStatusEvent("running", "run.completed")).toBe(true)
  expect(shouldApplyChatStatusEvent("completed", "model.attempt")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "run.started")).toBe(false)
  expect(shouldApplyChatStatusEvent("cancelled", "session.cancelled")).toBe(true)
  expect(shouldApplyChatStatusEvent("running", "tool.result")).toBe(true)
})

test("does not offer manual continue while a Session is still active", () => {
  expect(canOfferContinue("running", true)).toBe(false)
  expect(canOfferContinue("retrying", true)).toBe(false)
  expect(canOfferContinue("recovering", true)).toBe(false)
  expect(canOfferContinue("failed", true)).toBe(true)
})

test("does not reinsert a thinking placeholder after a runtime phase is visible", () => {
  expect(shouldSuppressThinkingHeartbeat("assistant.thinking", true)).toBe(true)
  expect(shouldSuppressThinkingHeartbeat("assistant.thinking", false)).toBe(false)
  expect(shouldSuppressThinkingHeartbeat("assistant.text", true)).toBe(false)
})
