/** Nexum 支持的语言 locale 与 Session 级 Prompt Profile。 */

import { loadNexumPromptResource } from "./prompt-resources.js"

export const NEXUM_DEFAULT_LOCALE = "zh-CN" as const

export const NEXUM_SUPPORTED_LOCALES = ["zh-CN", "en-US", "ja-JP"] as const

const NEXUM_PROMPT_PROFILE_VERSION = "1" as const
const LANGUAGE_PROMPT_FALLBACK = "Language policy unavailable."
const LANGUAGE_PROMPT_RESOURCES = {
  "zh-CN": new URL("./prompts/language-zh-CN.txt", import.meta.url),
  "en-US": new URL("./prompts/language-en-US.txt", import.meta.url),
  "ja-JP": new URL("./prompts/language-ja-JP.txt", import.meta.url),
} as const
const LANGUAGE_PROMPT_TEXTS = {
  "zh-CN": await loadNexumPromptResource(LANGUAGE_PROMPT_RESOURCES["zh-CN"], LANGUAGE_PROMPT_FALLBACK),
  "en-US": await loadNexumPromptResource(LANGUAGE_PROMPT_RESOURCES["en-US"], LANGUAGE_PROMPT_FALLBACK),
  "ja-JP": await loadNexumPromptResource(LANGUAGE_PROMPT_RESOURCES["ja-JP"], LANGUAGE_PROMPT_FALLBACK),
} as const

export type NexumLocale = (typeof NEXUM_SUPPORTED_LOCALES)[number]

export type NexumPromptProfile = {
  readonly version: "1"
  readonly locale: NexumLocale
  readonly displayName: string
  readonly outputLanguage: string
  readonly reasoningLanguage: string
  readonly systemPrompt: string
}

export type NexumLocaleErrorCode = "invalid_locale"

/** 全局当前 locale 的最小持久化端口。 */
export interface NexumLocaleStore {
  readonly get: () => Promise<NexumLocale>
  readonly set: (locale: NexumLocale) => Promise<NexumLocale>
}

/**
 * 表示请求了 Nexum 未支持的 locale。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-01
 */
export class NexumLocaleError extends Error {
  /**
   * 创建 locale 校验错误。
   *
   * @param code - 稳定的错误码
   * @param message - 面向开发者的错误信息
   * @author lvdaxianer@yeah.net
   * @date 2026-12-01
   */
  constructor(readonly code: NexumLocaleErrorCode, message: string) {
    super(message)
    this.name = "NexumLocaleError"
  }
}

/**
 * 校验并返回 Nexum 支持的 locale。
 *
 * @param value - 外部输入的 locale 标识
 * @returns 已校验的 Nexum locale
 * @author lvdaxianer@yeah.net
 * @date 2026-12-01
 */
export function requireNexumLocale(value: string): NexumLocale {
  const locale = NEXUM_SUPPORTED_LOCALES.find((candidate) => candidate === value)
  if (locale) return locale
  throw new NexumLocaleError("invalid_locale", `不支持的 locale: ${value}`)
}

/**
 * 根据 locale 创建语言 Prompt Profile 快照。
 *
 * @param locale - 目标 locale，省略时使用中文
 * @returns 可附加到 Session 的语言 Prompt Profile
 * @author lvdaxianer@yeah.net
 * @date 2026-12-01
 */
export function createNexumPromptProfile(locale: NexumLocale = NEXUM_DEFAULT_LOCALE): NexumPromptProfile {
  const normalized = requireNexumLocale(locale)
  return {
    version: NEXUM_PROMPT_PROFILE_VERSION,
    locale: normalized,
    displayName: languageName(normalized),
    outputLanguage: languageName(normalized),
    reasoningLanguage: languageName(normalized),
    systemPrompt: LANGUAGE_PROMPT_TEXTS[normalized],
  }
}

/**
 * 按需读取 locale 对应的语言策略提示词。
 *
 * @param locale - 目标 locale
 * @returns locale 对应的语言策略
 */
export function loadNexumLanguagePrompt(locale: NexumLocale = NEXUM_DEFAULT_LOCALE): Promise<string> {
  const normalized = requireNexumLocale(locale)
  return loadNexumPromptResource(LANGUAGE_PROMPT_RESOURCES[normalized], LANGUAGE_PROMPT_FALLBACK)
}

/**
 * 创建进程内 locale Store，供 Core 默认 Runtime 和内存 Runtime 使用。
 *
 * @param initialLocale - Store 的初始 locale
 * @returns 可读取和更新当前 locale 的 Store
 * @author lvdaxianer@yeah.net
 * @date 2026-12-01
 */
export function createNexumLocaleStore(initialLocale: NexumLocale = NEXUM_DEFAULT_LOCALE): NexumLocaleStore {
  let currentLocale = requireNexumLocale(initialLocale)
  return {
    async get() {
      return currentLocale
    },
    async set(locale) {
      currentLocale = requireNexumLocale(locale)
      return currentLocale
    },
  }
}

/**
 * 返回 locale 对应的展示语言名称。
 *
 * @param locale - 已校验的 Nexum locale
 * @returns 语言的本地化名称
 * @author lvdaxianer@yeah.net
 * @date 2026-12-01
 */
function languageName(locale: NexumLocale): string {
  // 英文 Session 使用英文名称，便于 UI 与 Prompt 复用同一语义。
  if (locale === "en-US") return "English"
  // 日文 Session 使用日文名称，避免语言标签再次混用英文。
  if (locale === "ja-JP") return "日本語"
  return "简体中文"
}
