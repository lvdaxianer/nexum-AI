import { expect, test } from "bun:test"
import {
  NEXUM_ATTACHMENT_INTERPRETATION_FAILED,
  NEXUM_ERROR_CODES,
  NEXUM_MULTIMODAL_UNSUPPORTED,
} from "../src/index.ts"
import type {
  NexumErrorCode,
  NexumAttachmentSummary,
  NexumImageAttachment,
  NexumImageAttachmentSummary,
  NexumImageInterpretationResult,
  NexumMessage,
  NexumProviderModel,
  NexumSessionPromptInput,
} from "../src/index.ts"

test("publishes compatible model kinds and preserves existing capabilities", () => {
  const llmModel = {
    providerID: "provider-a",
    adapterID: "default",
    presetID: "default",
    protocol: "chat-completions",
    modelID: "text-model",
    kind: "llm",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming"],
  } satisfies NexumProviderModel
  const multimodalModel = {
    providerID: "provider-a",
    adapterID: "default",
    presetID: "default",
    protocol: "chat-completions",
    modelID: "vision-model",
    kind: "multimodal",
    roles: ["llm", "multimodal"],
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
  } satisfies NexumProviderModel

  expect(llmModel.kind).toBe("llm")
  expect(multimodalModel.kind).toBe("multimodal")
  expect(multimodalModel.roles).toEqual(["llm", "multimodal"])
  expect(multimodalModel.capabilities).toContain("vision")
})

test("keeps attachment Base64 in prompt input and out of history summaries", () => {
  const attachment: NexumImageAttachment = {
    name: "screen.png",
    mime: "image/png",
    base64: "AQIDBA==",
  }
  const prompt: NexumSessionPromptInput = { text: "请描述图片", attachments: [attachment] }
  const summary: NexumImageAttachmentSummary & { status: "parsed" } = {
    name: attachment.name,
    mime: attachment.mime,
    kind: "image",
    status: "parsed",
  }
  const interpretation: NexumImageInterpretationResult = {
    status: "parsed",
    attachment: summary,
    text: "图片中有一块屏幕",
  }
  const message: NexumMessage = { role: "user", content: prompt.text, attachments: [summary] }
  const summaryHasBase64: "base64" extends keyof NexumAttachmentSummary ? true : false = false
  const interpretationHasBase64: "base64" extends keyof Extract<NexumImageInterpretationResult, { status: "parsed" }> ? true : false = false

  expect(prompt.attachments?.[0]?.base64).toBe("AQIDBA==")
  expect(JSON.stringify(message)).not.toContain("AQIDBA==")
  expect(JSON.stringify(interpretation)).not.toContain("AQIDBA==")
  expect(summaryHasBase64).toBe(false)
  expect(interpretationHasBase64).toBe(false)
})

test("publishes stable multimodal protocol error codes", () => {
  const unsupported: NexumErrorCode = NEXUM_MULTIMODAL_UNSUPPORTED
  const interpretationFailed: NexumErrorCode = NEXUM_ATTACHMENT_INTERPRETATION_FAILED

  expect(NEXUM_ERROR_CODES).toEqual([
    "NEXUM_MULTIMODAL_UNSUPPORTED",
    "NEXUM_ATTACHMENT_INTERPRETATION_FAILED",
    "NEXUM_RUN_TIMEOUT",
    "NEXUM_RUN_CANCELLED",
    "NEXUM_SESSION_DISCONNECTED",
    "NEXUM_TRANSPORT_ERROR",
    "NEXUM_INVALID_LOCALE",
    "NEXUM_IDEMPOTENCY_CONFLICT",
    "NEXUM_IDEMPOTENCY_IN_PROGRESS",
    "NEXUM_EVENT_CURSOR_EXPIRED",
    "NEXUM_EVENT_GAP",
    "NEXUM_INTERACTION_RECOVERY_REQUIRED",
    "NEXUM_INTERACTION_EXPIRED",
    "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE",
    "NEXUM_MODEL_CONFIGURATION_INVALID",
    "NEXUM_SESSION_MODEL_UPDATE_CONFLICT",
    "NEXUM_SUBAGENT_NOT_FOUND",
    "NEXUM_SUBAGENT_PARENT_MISMATCH",
    "NEXUM_SUBAGENT_BUSY",
    "NEXUM_SUBAGENT_NOT_CONTINUABLE",
    "NEXUM_SUBAGENT_RECOVERY_EXHAUSTED",
    "NEXUM_SUBAGENT_RESULT_PENDING",
    "NEXUM_SUBAGENT_NO_RESPONSE",
    "NEXUM_SUBAGENT_INVALID_TRANSITION",
  ])
  expect(unsupported).toBe("NEXUM_MULTIMODAL_UNSUPPORTED")
  expect(interpretationFailed).toBe("NEXUM_ATTACHMENT_INTERPRETATION_FAILED")
})
