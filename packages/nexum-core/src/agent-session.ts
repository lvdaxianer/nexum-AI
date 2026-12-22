import type {
  AgentAdapterError,
  AgentAdapterErrorCode,
  AgentEvent,
  AgentEventInput,
  AgentSessionIdentity,
  AgentSessionStatus,
} from "@nexum/protocol"

const ERROR_MESSAGES: Record<AgentAdapterErrorCode, string> = {
  invalid_request: "Agent request is invalid",
  not_configured: "Agent adapter is not configured",
  authentication_failed: "Agent authentication failed",
  authorization_denied: "Agent authorization was denied",
  unavailable: "Agent is unavailable",
  protocol_error: "Agent protocol error",
  upstream_timeout: "Agent provider timed out",
  rate_limited: "Agent provider rate limited the request",
  cancelled: "Agent request was cancelled",
  session_not_found: "Agent provider session was not found",
  resume_unavailable: "Agent provider session cannot be resumed",
  unsupported_capability: "Agent capability is not supported",
  duplicate_delivery: "Agent event was delivered more than once",
  upstream_failed: "Agent provider failed",
}

const RETRYABLE_ERROR_CODES = new Set<AgentAdapterErrorCode>([
  "unavailable",
  "upstream_timeout",
  "rate_limited",
  "upstream_failed",
])

export interface NexumAgentSession {
  readonly identity: AgentSessionIdentity
  readonly status: AgentSessionStatus
  readonly sequence: number
  readonly terminalEvent?: AgentEvent
  readonly accept: (input: AgentEventInput) => AgentEvent | undefined
}

export function createNexumAgentSession(identity: AgentSessionIdentity): NexumAgentSession {
  let sequence = 0
  let status: AgentSessionStatus = "active"
  let terminalEvent: AgentEvent | undefined

  return {
    identity,
    get status() {
      return status
    },
    get sequence() {
      return sequence
    },
    get terminalEvent() {
      return terminalEvent
    },
    accept(input) {
      if (status !== "active") return undefined

      const { sourceEventID, occurredAt, ...payload } = input
      sequence += 1
      const event = {
        ...payload,
        ...identity,
        eventID: isSafeEventID(sourceEventID) ? sourceEventID : `${identity.dispatchID}:${sequence}`,
        sequence,
        occurredAt: normalizeOccurredAt(occurredAt),
      } as AgentEvent
      const terminalStatus = getTerminalStatus(event)
      if (terminalStatus) {
        status = terminalStatus
        terminalEvent = event
      }
      return event
    },
  }
}

function isSafeEventID(value: string | undefined): value is string {
  return value !== undefined && /^[A-Za-z0-9._:-]{1,128}$/.test(value)
}

function normalizeOccurredAt(value: string | undefined): string {
  if (value === undefined) return new Date().toISOString()
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return new Date().toISOString()
  return new Date(timestamp).toISOString()
}

export function classifyNexumAgentError(error: unknown): AgentAdapterError {
  const details = readErrorDetails(error)
  const code = classifyErrorCode(details.code, details.message)
  return {
    code,
    message: ERROR_MESSAGES[code],
    retryable: RETRYABLE_ERROR_CODES.has(code),
  }
}

function getTerminalStatus(event: AgentEvent): Exclude<AgentSessionStatus, "active"> | undefined {
  if (event.type === "agent.completed") return "completed"
  if (event.type === "agent.failed") return "failed"
  if (event.type === "agent.cancelled") return "cancelled"
  return undefined
}

function readErrorDetails(error: unknown): { readonly code?: string; readonly message?: string } {
  if (error instanceof Error) return { code: error.name, message: error.message }
  if (typeof error === "string") return { message: error }
  if (typeof error !== "object" || error === null) return {}

  const record = error as Record<string, unknown>
  return {
    code: typeof record.code === "string" ? record.code : undefined,
    message: typeof record.message === "string" ? record.message : undefined,
  }
}

function classifyErrorCode(code: string | undefined, message: string | undefined): AgentAdapterErrorCode {
  const candidate = `${code ?? ""} ${message ?? ""}`.toLowerCase()
  if (candidate.includes("auth") || candidate.includes("credential") || candidate.includes("unauthenticated")) {
    return "authentication_failed"
  }
  if (
    candidate.includes("forbidden") ||
    candidate.includes("permission denied") ||
    candidate.includes("authorization")
  ) {
    return "authorization_denied"
  }
  if (candidate.includes("timeout") || candidate.includes("timed out")) return "upstream_timeout"
  if (candidate.includes("rate limit") || candidate.includes("too many requests") || candidate.includes("429")) {
    return "rate_limited"
  }
  if (candidate.includes("cancel") || candidate.includes("abort")) return "cancelled"
  if (candidate.includes("unsupported") || candidate.includes("not support")) return "unsupported_capability"
  if (candidate.includes("session") && candidate.includes("not found")) return "session_not_found"
  if (candidate.includes("resume") && candidate.includes("unavailable")) return "resume_unavailable"
  if (candidate.includes("not configured") || candidate.includes("configuration")) return "not_configured"
  if (candidate.includes("invalid") || candidate.includes("bad request")) return "invalid_request"
  if (candidate.includes("protocol") || candidate.includes("json-rpc") || candidate.includes("handshake")) {
    return "protocol_error"
  }
  if (candidate.includes("unavailable") || candidate.includes("disconnected") || candidate.includes("connection")) {
    return "unavailable"
  }
  return "upstream_failed"
}
