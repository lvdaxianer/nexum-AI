import { expect, test } from "bun:test"
import { CHAT_SURFACE_LOCALES, COMPOSER_TIP_COPY_KEYS, chatSurfaceCatalog, chatSurfaceText, normalizeChatSurfaceLocale } from "../src/i18n.ts"

test("ships Chinese, English, and Japanese UI catalogs with Chinese fallback", () => {
  expect(CHAT_SURFACE_LOCALES).toEqual(["zh-CN", "en-US", "ja-JP"])
  expect(normalizeChatSurfaceLocale(undefined)).toBe("zh-CN")
  expect(normalizeChatSurfaceLocale("fr-FR")).toBe("zh-CN")
  expect(chatSurfaceText("en-US", "send")).toBe("Send")
  expect(chatSurfaceText("ja-JP", "send")).toBe("送信")
  expect(chatSurfaceText("zh-CN", "send")).toBe("发送")
})

test("supports safe named interpolation for counts and identifiers", () => {
  expect(chatSurfaceText("en-US", "contextSources", { count: 3 })).toBe("Context sources 3")
  expect(chatSurfaceText("ja-JP", "attachedFile", { name: "README.md" })).toBe("添付ファイル README.md")
  expect(chatSurfaceCatalog("en-US").permissionTitle).toBe("Permission required")
})

test("ships localized runtime phase labels", () => {
  expect(chatSurfaceText("zh-CN", "runtimePhase", { value: chatSurfaceText("zh-CN", "runtimePhaseWaitingModel") })).toContain("等待模型响应")
  expect(chatSurfaceText("en-US", "runtimePhase", { value: chatSurfaceText("en-US", "runtimePhaseWaitingModel") })).toContain("Waiting for model")
  expect(chatSurfaceText("ja-JP", "runtimePhase", { value: chatSurfaceText("ja-JP", "runtimePhaseWaitingModel") })).toContain("モデルの応答待ち")
  const keys = ["runtimePhasePreparing", "runtimePhaseCompacting", "runtimePhaseWaitingModel", "runtimePhaseStreamingReasoning", "runtimePhaseStreamingText", "runtimePhaseWaitingTool", "runtimePhaseRunningTool", "runtimePhaseWaitingPermission", "runtimePhaseWaitingQuestion", "runtimePhaseRetrying", "runtimePhaseSettling"] as const
  for (const locale of CHAT_SURFACE_LOCALES) {
    expect(new Set(keys.map((key) => chatSurfaceText(locale, key))).size).toBe(keys.length)
  }
})

test("ships localized composer rotation tips for every supported locale", () => {
  for (const locale of CHAT_SURFACE_LOCALES) {
    const texts = COMPOSER_TIP_COPY_KEYS.map((key) => chatSurfaceText(locale, key))
    expect(texts.every((text) => text.trim().length > 0)).toBe(true)
    expect(new Set(texts).size).toBe(COMPOSER_TIP_COPY_KEYS.length)
  }
})
