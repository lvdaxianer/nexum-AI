export type ChatRuntimePhase = "preparing" | "compacting" | "waiting_model" | "streaming_reasoning" | "streaming_text" | "waiting_tool" | "running_tool" | "waiting_permission" | "waiting_question" | "retrying" | "settling"
export type ChatRuntimeActivity = { readonly executionID: string; readonly phase: ChatRuntimePhase; readonly updatedAt: string; readonly step?: number }

const chatRuntimePhases = new Set<ChatRuntimePhase>(["preparing", "compacting", "waiting_model", "streaming_reasoning", "streaming_text", "waiting_tool", "running_tool", "waiting_permission", "waiting_question", "retrying", "settling"])

export function chatStatusAfterSessionSwitch(sessionID: string): "recovering" | "no session" {
  return sessionID ? "recovering" : "no session"
}

export function isActiveChatRuntimeStatus(status: string): boolean {
  return status === "running" || status === "streaming" || status === "retrying" || status === "recovering" || status === "awaiting permission" || status === "awaiting question"
}

export function shouldShowInlineRuntimePhase(input: {
  readonly status: string
  readonly liveTailVisible: boolean
  readonly tail?: { readonly kind: string; readonly status: string; readonly thinking?: boolean; readonly contentLength?: number }
}): boolean {
  if (!isActiveChatRuntimeStatus(input.status) || input.liveTailVisible) return false
  const tail = input.tail
  if (!tail) return true
  if (tail.kind === "assistant" && tail.status === "streaming") return false
  if (tail.kind === "reasoning" && (tail.status === "streaming" || tail.status === "running") && (tail.contentLength ?? 0) >= 8) return false
  if (tail.thinking && (tail.status === "running" || tail.status === "streaming")) return false
  return true
}

export function parseChatRuntimeActivity(value: unknown): ChatRuntimeActivity | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const candidate = value as Record<string, unknown>
  const executionID = typeof candidate.executionID === "string" ? candidate.executionID : ""
  const phase = candidate.phase
  const updatedAt = typeof candidate.updatedAt === "string" ? candidate.updatedAt : ""
  if (!executionID || typeof phase !== "string" || !chatRuntimePhases.has(phase as ChatRuntimePhase) || !updatedAt) return undefined
  return {
    executionID,
    phase: phase as ChatRuntimePhase,
    updatedAt,
    ...(typeof candidate.step === "number" ? { step: candidate.step } : {}),
  }
}
