import { expect, test } from "bun:test"
import { canOfferContinue, resolveChatPromptAdmission, shouldApplyChatStatusEvent } from "../src/chat-surface.tsx"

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
  expect(resolveChatPromptAdmission("no session")).toBe("blocked")
})

test("does not let late non-terminal events resurrect a terminal session", () => {
  expect(shouldApplyChatStatusEvent("cancelled", "tool.result")).toBe(false)
  expect(shouldApplyChatStatusEvent("failed", "assistant.thinking")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "model.attempt")).toBe(true)
  expect(shouldApplyChatStatusEvent("completed", "run.started")).toBe(true)
  expect(shouldApplyChatStatusEvent("cancelled", "session.cancelled")).toBe(true)
  expect(shouldApplyChatStatusEvent("running", "tool.result")).toBe(true)
})

test("does not offer manual continue while a Session is still active", () => {
  expect(canOfferContinue("running", true)).toBe(false)
  expect(canOfferContinue("retrying", true)).toBe(false)
  expect(canOfferContinue("recovering", true)).toBe(false)
  expect(canOfferContinue("failed", true)).toBe(true)
})
