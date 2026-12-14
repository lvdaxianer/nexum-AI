/** 三种模型协议共用的本地 serializer-aware token 估算 primitive。 */

import {
  estimateNexumContextTokens,
  type ModelPrompt,
  type NexumContextTokenBreakdown,
  type NexumContextTokenEstimate,
} from "@nexum/core"

/**
 * 根据协议真实序列化后的 body 估算协议 envelope，并保留 Core 的语义分项。
 *
 * 该函数只接收已构造的内存对象；它不会读取配置、credential 或发起网络请求。
 */
export function estimateSerializedNexumPrompt(input: ModelPrompt, serialized: unknown): NexumContextTokenEstimate {
  const base = estimateNexumContextTokens(input)
  const serializedTokens = textTokens(JSON.stringify(redactInlineBinary(serialized)))
  const semanticTokens = base.inputTokens - base.breakdown.protocolOverhead
  const protocolOverhead = Math.max(base.breakdown.protocolOverhead, serializedTokens - semanticTokens)
  const breakdown: NexumContextTokenBreakdown = {
    ...base.breakdown,
    protocolOverhead,
  }
  return {
    inputTokens: semanticTokens + protocolOverhead,
    source: "protocol",
    confidence: "conservative",
    breakdown,
  }
}

function redactInlineBinary(value: unknown, key?: string): unknown {
  if (typeof value === "string") {
    if (key === "base64" || key === "data") return "<inline-binary>"
    const marker = value.indexOf(";base64,")
    if (value.startsWith("data:") && marker >= 0) return `${value.slice(0, marker + ";base64,".length)}<inline-binary>`
    return value
  }
  if (Array.isArray(value)) return value.map((entry) => redactInlineBinary(entry))
  if (!value || typeof value !== "object") return value
  return Object.fromEntries(Object.entries(value).map(([entryKey, entry]) => [entryKey, redactInlineBinary(entry, entryKey)]))
}

function textTokens(value: string): number {
  if (!value) return 0
  return Math.max(1, Math.ceil(Array.from(value).length / 4))
}
