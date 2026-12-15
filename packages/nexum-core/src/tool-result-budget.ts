import type { ModelMessage } from "./index.js"

const APPROXIMATE_CHARACTERS_PER_TOKEN = 4
const TRUNCATION_MARKER = "\n[结果已截断]\n"

export interface NexumToolResultBudget {
  readonly totalTokens?: number
  readonly perResultTokens?: number
}

/** 限制模型可见的工具结果，不修改 Session durable history。 */
export function limitNexumToolResults(
  messages: readonly ModelMessage[],
  budget?: NexumToolResultBudget,
): ModelMessage[] {
  const totalTokens = normalizeBudget(budget?.totalTokens)
  const perResultTokens = normalizeBudget(budget?.perResultTokens)
  if (totalTokens === undefined && perResultTokens === undefined) return [...messages]

  let remainingTokens = totalTokens
  let changed = false
  const limited = [...messages]
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (!message || message.role !== "tool") continue
    const resultTokens = remainingTokens === undefined
      ? perResultTokens
      : Math.min(perResultTokens ?? remainingTokens, remainingTokens)
    if (resultTokens === undefined) continue
    const content = truncateToolResult(message.content, resultTokens)
    if (content === message.content) {
      if (remainingTokens !== undefined) remainingTokens = Math.max(0, remainingTokens - estimateTokens(content))
      continue
    }
    changed = true
    if (remainingTokens !== undefined) remainingTokens = Math.max(0, remainingTokens - estimateTokens(content))
    limited[index] = { ...message, content }
  }

  return changed ? limited : [...messages]
}

function normalizeBudget(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || !Number.isInteger(value) || value <= 0) return undefined
  return value
}

function estimateTokens(value: string): number {
  return Math.ceil(value.length / APPROXIMATE_CHARACTERS_PER_TOKEN)
}

function truncateToolResult(content: string, maxTokens: number): string {
  if (maxTokens <= 0) return "[结果已省略]"
  const maxCharacters = maxTokens * APPROXIMATE_CHARACTERS_PER_TOKEN
  if (content.length <= maxCharacters) return content
  if (maxCharacters <= TRUNCATION_MARKER.length) return content.slice(0, maxCharacters)
  const availableCharacters = maxCharacters - TRUNCATION_MARKER.length
  const headCharacters = Math.ceil(availableCharacters / 2)
  const tailCharacters = Math.floor(availableCharacters / 2)
  return `${content.slice(0, headCharacters)}${TRUNCATION_MARKER}${content.slice(-tailCharacters)}`
}
