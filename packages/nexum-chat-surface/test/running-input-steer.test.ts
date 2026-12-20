import { expect, test } from "bun:test"
import { resolveChatPromptAdmission } from "../src/chat-surface.tsx"

test("routes active runs to steer and keeps interaction states blocked", () => {
  expect(resolveChatPromptAdmission("running")).toBe("steer")
  expect(resolveChatPromptAdmission("retrying")).toBe("steer")
  expect(resolveChatPromptAdmission("idle")).toBe("prompt")
  expect(resolveChatPromptAdmission("completed")).toBe("prompt")
  expect(resolveChatPromptAdmission("awaiting permission")).toBe("blocked")
  expect(resolveChatPromptAdmission("awaiting question")).toBe("blocked")
  expect(resolveChatPromptAdmission("no session")).toBe("blocked")
})
