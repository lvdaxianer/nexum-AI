import {
  classifyNexumAgentError,
  createNexumAgentSession,
} from "@nexum/core"
import type {
  NexumAgentAdapter,
  NexumFetch,
} from "@nexum/core"
import {
  NEXUM_AGENT_EVENT_TYPES,
  NEXUM_AGENT_PROTOCOL_VERSION,
} from "@nexum/protocol"
import type {
  AgentAdapterError,
  AgentAdapterErrorCode,
  AgentBinding,
  AgentDescriptor,
  AgentEvent,
  AgentEventInput,
  AgentSessionIdentity,
} from "@nexum/protocol"

const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_RETRIES = 2
const DEFAULT_RETRY_BASE_DELAY_MS = 100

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

export type HttpAgentCredential =
  | { readonly kind: "bearer"; readonly value: string }
  | { readonly kind: "api_key"; readonly value: string }

export interface HttpAgentAdapterOptions {
  readonly descriptor: AgentDescriptor
  readonly fetch?: NexumFetch
  readonly credentialResolver?: (authRef: string) => Promise<HttpAgentCredential | undefined>
  readonly timeoutMs?: number
  readonly maxRetries?: number
  readonly retryBaseDelayMs?: number
}

export interface HttpAgentStartInput extends AgentSessionIdentity {
  readonly text: string
  readonly attempt?: number
  readonly idempotencyKey?: string
  readonly checkpointSummary?: string
  readonly signal?: AbortSignal
}

export interface HttpAgentSession {
  readonly providerSessionID: string
  readonly binding: AgentBinding
  readonly events: AsyncIterable<AgentEvent>
  readonly resolvePermission: (requestID: string, decision: "allow" | "deny") => Promise<void>
  readonly resolveQuestion: (requestID: string, answer: string) => Promise<void>
  readonly interrupt: () => Promise<void>
  readonly close: () => Promise<void>
}

export interface HttpAgentAdapter extends NexumAgentAdapter {
  readonly start: (input: HttpAgentStartInput) => Promise<HttpAgentSession>
  readonly resume: (input: HttpAgentStartInput & { readonly providerSessionID: string }) => Promise<HttpAgentSession>
  readonly recover: (input: HttpAgentStartInput & { readonly providerSessionID: string; readonly checkpointSummary: string }) => Promise<HttpAgentSession>
}

interface HttpAgentRequestState {
  currentController?: AbortController
  interrupted: boolean
  closed: boolean
  resolvedCredential?: HttpAgentCredential
  credentialResolved: boolean
}

interface HttpAgentRequest {
  readonly response: Response
  readonly signal: AbortSignal
  readonly cleanup: () => void
}

class HttpAgentError extends Error {
  constructor(
    readonly code: AgentAdapterErrorCode,
    readonly retryable: boolean,
    readonly upstreamCode?: string,
  ) {
    super(ERROR_MESSAGES[code])
    this.name = "HttpAgentError"
  }
}

export function createHttpAgentAdapter(options: HttpAgentAdapterOptions): HttpAgentAdapter {
  const endpoint = requireEndpoint(options.descriptor.endpoint)
  const fetcher = options.fetch ?? fetch
  const timeoutMs = normalizePositiveInteger(options.timeoutMs, DEFAULT_TIMEOUT_MS)
  const maxRetries = normalizeNonNegativeInteger(options.maxRetries, DEFAULT_MAX_RETRIES)
  const retryBaseDelayMs = normalizeNonNegativeInteger(options.retryBaseDelayMs, DEFAULT_RETRY_BASE_DELAY_MS)

  return {
    descriptor: options.descriptor,
    start: (input) => createSession(input, "start"),
    resume: (input) => createSession(input, "resume"),
    recover: (input) => createSession({ ...input, checkpointSummary: input.checkpointSummary }, "recover"),
  }

  async function createSession(input: HttpAgentStartInput, operation: "start" | "resume" | "recover"): Promise<HttpAgentSession> {
    const providerSessionID = input.providerSessionID ?? `http:${options.descriptor.id}:${input.dispatchID}`
    const identity: AgentSessionIdentity = {
      taskID: input.taskID,
      dispatchID: input.dispatchID,
      agentID: input.agentID,
      providerSessionID,
      ...(input.correlationID ? { correlationID: input.correlationID } : {}),
    }
    const session = createNexumAgentSession(identity)
    const idempotencyKey = input.idempotencyKey ?? `nexum:${input.taskID}:${input.dispatchID}:${input.attempt ?? 1}`
    let bindingStatus: AgentBinding["status"] = "active"
    let lastAcceptedInputID: string | undefined
    let lastSettledTurnID: string | undefined
    const state: HttpAgentRequestState = {
      interrupted: false,
      closed: false,
      credentialResolved: false,
    }

    const result: HttpAgentSession = {
      providerSessionID,
      get binding() {
        return {
          dispatchID: input.dispatchID,
          taskID: input.taskID,
          agentID: input.agentID,
          providerSessionID,
          status: bindingStatus,
          ...(lastAcceptedInputID ? { lastAcceptedInputID } : {}),
          ...(lastSettledTurnID ? { lastSettledTurnID } : {}),
          checkpoint: { format: "http-agent.v1", valueRef: `http-agent://${options.descriptor.id}/${providerSessionID}` },
          updatedAt: new Date().toISOString(),
        }
      },
      events: {
        [Symbol.asyncIterator]: async function*() {
          const started = session.accept({ type: "agent.started", data: { attempt: input.attempt ?? 1 } })
          if (started) yield started
          if (state.closed || state.interrupted || input.signal?.aborted) {
            const cancelled = session.accept({ type: "agent.cancelled", data: { result: "cancelled", reason: "HTTP Agent request cancelled" } })
            if (cancelled) yield cancelled
            bindingStatus = "closed"
            return
          }

          const seenDeliveryIDs = new Set<string>()
          for (let retry = 0; retry <= maxRetries; retry += 1) {
            if (retry > 0) await wait(retryBaseDelayMs * retry)
            try {
              const request = await requestWithTimeout(state, input, operation, providerSessionID, idempotencyKey)
              lastAcceptedInputID = idempotencyKey
              try {
                for await (const delivery of readResponseEvents(request.response, request.signal)) {
                  const parsed = parseWireEvent(delivery.payload, delivery.id)
                  if (!parsed) throw new HttpAgentError("protocol_error", false)
                  if (parsed.deliveryID && seenDeliveryIDs.has(parsed.deliveryID)) continue
                  if (parsed.deliveryID) seenDeliveryIDs.add(parsed.deliveryID)
                  if (parsed.input.type === "agent.started") continue
                  const event = session.accept(parsed.input)
                  if (!event) continue
                  yield event
                  if (isTerminal(event)) {
                    lastSettledTurnID = idempotencyKey
                    bindingStatus = event.type === "agent.completed" ? "closed" : "unavailable"
                    return
                  }
                }
                throw new HttpAgentError("unavailable", true)
              } finally {
                request.cleanup()
              }
            } catch (error) {
              if (state.interrupted || input.signal?.aborted) {
                const cancelled = session.accept({ type: "agent.cancelled", data: { result: "cancelled", reason: "HTTP Agent request cancelled" } })
                if (cancelled) yield cancelled
                bindingStatus = "closed"
                return
              }
              const stableError = toStableError(error)
              if (stableError.retryable && retry < maxRetries) continue
              const failed = session.accept({ type: "agent.failed", data: { result: "failed", error: stableError } })
              if (failed) yield failed
              bindingStatus = "unavailable"
              return
            }
          }
        },
      },
      resolvePermission: (requestID, decision) => sendInteraction(state, input, providerSessionID, idempotencyKey, requestID, { decision }),
      resolveQuestion: (requestID, answer) => sendInteraction(state, input, providerSessionID, idempotencyKey, requestID, { answer }),
      async interrupt() {
        state.interrupted = true
        state.currentController?.abort()
      },
      async close() {
        state.closed = true
        bindingStatus = "closed"
        state.currentController?.abort()
      },
    }
    return result
  }

  async function requestWithTimeout(
    state: HttpAgentRequestState,
    input: HttpAgentStartInput,
    operation: "start" | "resume" | "recover" | "interaction",
    providerSessionID: string,
    idempotencyKey: string,
    interaction?: { readonly requestID: string; readonly decision?: "allow" | "deny"; readonly answer?: string },
  ): Promise<HttpAgentRequest> {
    const controller = new AbortController()
    state.currentController = controller
    let timedOut = false
    let handedOff = false
    const abortFromCaller = () => controller.abort()
    input.signal?.addEventListener("abort", abortFromCaller, { once: true })
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    try {
      const credential = await resolveCredential(state)
      const headers: Record<string, string> = {
        accept: "text/event-stream, application/json",
        "content-type": "application/json",
        "x-nexum-agent-protocol": NEXUM_AGENT_PROTOCOL_VERSION,
        "x-nexum-request-id": `nexum:${input.dispatchID}:${input.attempt ?? 1}`,
        "idempotency-key": idempotencyKey,
      }
      if (credential?.kind === "bearer") headers.authorization = `Bearer ${credential.value}`
      if (credential?.kind === "api_key") headers["x-api-key"] = credential.value
      const response = await fetcher(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
          operation,
          taskID: input.taskID,
          dispatchID: input.dispatchID,
          agentID: input.agentID,
          providerSessionID,
          text: input.text,
          attempt: input.attempt ?? 1,
          idempotencyKey,
          ...(input.correlationID ? { correlationID: input.correlationID } : {}),
          ...(input.checkpointSummary ? { checkpointSummary: input.checkpointSummary } : {}),
          ...(interaction ? { interaction } : {}),
        }),
        signal: controller.signal,
      })
      handedOff = true
      return {
        response,
        signal: controller.signal,
        cleanup: () => cleanupRequest(state, controller, timer, input.signal, abortFromCaller),
      }
    } catch (error) {
      if (input.signal?.aborted || state.interrupted || state.closed) throw new HttpAgentError("cancelled", false)
      if (timedOut || isAbortError(error)) throw new HttpAgentError("upstream_timeout", true)
      if (error instanceof HttpAgentError) throw error
      throw new HttpAgentError("unavailable", true)
    } finally {
      if (!handedOff) cleanupRequest(state, controller, timer, input.signal, abortFromCaller)
    }
  }

  async function sendInteraction(
    state: HttpAgentRequestState,
    input: HttpAgentStartInput,
    providerSessionID: string,
    idempotencyKey: string,
    requestID: string,
    response: { readonly decision?: "allow" | "deny"; readonly answer?: string },
  ): Promise<void> {
    const request = await requestWithTimeout(state, input, "interaction", providerSessionID, `${idempotencyKey}:interaction:${requestID}`, {
      requestID,
      ...response,
    })
    try {
      if (!request.response.ok) throw responseError(request.response)
    } finally {
      request.cleanup()
    }
  }

  async function resolveCredential(state: HttpAgentRequestState): Promise<HttpAgentCredential | undefined> {
    if (state.credentialResolved) return state.resolvedCredential
    state.credentialResolved = true
    if (!options.descriptor.authRef) return undefined
    if (!options.credentialResolver) throw new HttpAgentError("not_configured", false)
    state.resolvedCredential = await options.credentialResolver(options.descriptor.authRef)
    if (!state.resolvedCredential?.value) throw new HttpAgentError("not_configured", false)
    return state.resolvedCredential
  }
}

async function* readResponseEvents(response: Response, signal: AbortSignal): AsyncIterable<{ readonly id?: string; readonly payload: unknown }> {
  if (!response.ok) throw responseError(response)
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? ""
  if (contentType.includes("text/event-stream")) {
    yield* readSSE(response, signal)
    return
  }
  const text = await response.text()
  if (!text.trim()) throw new HttpAgentError("protocol_error", false)
  if (contentType.includes("ndjson") || contentType.includes("x-json-lines")) {
    for (const line of text.split("\n").map((item) => item.trim()).filter(Boolean)) {
      yield { payload: parseJSON(line) }
    }
    return
  }
  const payload = parseJSON(text)
  if (Array.isArray(payload)) {
    for (const item of payload) yield { payload: item }
    return
  }
  const record = recordValue(payload)
  if (Array.isArray(record?.events)) {
    for (const item of record.events) yield { payload: item }
    return
  }
  yield { payload }
}

function cleanupRequest(
  state: HttpAgentRequestState,
  controller: AbortController,
  timer: ReturnType<typeof setTimeout>,
  signal: AbortSignal | undefined,
  abortFromCaller: () => void,
): void {
  clearTimeout(timer)
  signal?.removeEventListener("abort", abortFromCaller)
  if (state.currentController === controller) state.currentController = undefined
}

async function* readSSE(response: Response, signal: AbortSignal): AsyncIterable<{ readonly id?: string; readonly payload: unknown }> {
  if (!response.body) throw new HttpAgentError("protocol_error", false)
  const reader = response.body.getReader()
  let aborted = false
  const cancel = () => {
    aborted = true
    void reader.cancel()
  }
  signal.addEventListener("abort", cancel, { once: true })
  const decoder = new TextDecoder()
  let buffer = ""
  let eventID: string | undefined
  let data: string[] = []
  try {
    while (true) {
      const result = await reader.read()
      if (result.done) break
      buffer += decoder.decode(result.value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (line === "") {
          if (data.length > 0) {
            yield { id: eventID, payload: parseJSON(data.join("\n")) }
            data = []
          }
          eventID = undefined
          continue
        }
        if (line.startsWith("id:")) eventID = line.slice(3).trim()
        if (line.startsWith("data:")) data.push(line.slice(5).trim())
      }
    }
    if (aborted) throw new HttpAgentError("upstream_timeout", true)
    buffer += decoder.decode()
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        if (line.startsWith("data:")) data.push(line.slice(5).trim())
        if (line.startsWith("id:")) eventID = line.slice(3).trim()
      }
    }
    if (data.length > 0) yield { id: eventID, payload: parseJSON(data.join("\n")) }
  } finally {
    signal.removeEventListener("abort", cancel)
  }
}

function parseWireEvent(payload: unknown, envelopeID?: string): { readonly input: AgentEventInput; readonly deliveryID?: string } | undefined {
  const envelope = recordValue(payload)
  const event = recordValue(envelope?.event) ?? envelope
  const type = event?.type
  const data = event?.data
  if (!isAgentEventType(type) || !isRecord(data)) return undefined
  const deliveryID = stringValue(envelope?.sourceEventID) || stringValue(envelope?.eventID) || stringValue(event?.sourceEventID) || stringValue(event?.eventID) || envelopeID
  if (!isValidEventData(type, data)) return undefined
  if (type === "agent.failed") {
    return {
      deliveryID,
      input: {
        type,
        data: { result: "failed", error: toStableError(data.error) },
        ...(deliveryID ? { sourceEventID: deliveryID } : {}),
      },
    }
  }
  return {
    deliveryID,
    input: {
      type,
      data,
      ...(deliveryID ? { sourceEventID: deliveryID } : {}),
    } as AgentEventInput,
  }
}

function isValidEventData(type: string, data: Record<string, unknown>): boolean {
  if (type === "agent.message.delta") return isString(data.messageID) && isString(data.delta) && (data.format === "plain" || data.format === "markdown")
  if (type === "agent.message.completed") return isString(data.messageID)
  if (type === "agent.reasoning.delta") return isString(data.messageID) && isString(data.delta)
  if (type === "agent.tool.started") return isString(data.toolCallID) && isString(data.name)
  if (type === "agent.tool.updated") return isString(data.toolCallID) && ["running", "waiting", "failed"].includes(String(data.status))
  if (type === "agent.tool.completed") return isString(data.toolCallID) && ["completed", "failed", "cancelled"].includes(String(data.status))
  if (type === "agent.plan.updated") return Number.isSafeInteger(data.revision) && isString(data.summary) && Array.isArray(data.steps) && data.steps.every(isString)
  if (type === "agent.permission.requested") return isString(data.requestID) && isString(data.scope) && isString(data.description)
  if (type === "agent.permission.resolved") return isString(data.requestID) && (data.decision === "allow" || data.decision === "deny")
  if (type === "agent.question.requested") return isString(data.questionID) && isString(data.prompt) && (data.options === undefined || (Array.isArray(data.options) && data.options.every(isString)))
  if (type === "agent.question.resolved") return isString(data.questionID) && isString(data.answer)
  if (type === "agent.artifact.created") return isRecord(data.artifact)
  if (type === "agent.heartbeat") return ["working", "waiting", "idle"].includes(String(data.activity))
  if (type === "agent.completed" || type === "agent.cancelled") return data.result === type.slice("agent.".length)
  if (type === "agent.failed") return isRecord(data.error)
  return type === "agent.started" && Number.isSafeInteger(data.attempt)
}

function toStableError(error: unknown): AgentAdapterError {
  if (error instanceof HttpAgentError) {
    return { code: error.code, message: ERROR_MESSAGES[error.code], retryable: error.retryable, ...(error.upstreamCode ? { upstreamCode: error.upstreamCode } : {}) }
  }
  return classifyNexumAgentError(error)
}

function responseError(response: Response): HttpAgentError {
  const status = response.status
  if (status === 401) return new HttpAgentError("authentication_failed", false, String(status))
  if (status === 403) return new HttpAgentError("authorization_denied", false, String(status))
  if (status === 404) return new HttpAgentError("unavailable", false, String(status))
  if (status === 408) return new HttpAgentError("upstream_timeout", true, String(status))
  if (status === 409) return new HttpAgentError("upstream_failed", false, String(status))
  if (status === 422) return new HttpAgentError("invalid_request", false, String(status))
  if (status === 429) return new HttpAgentError("rate_limited", true, String(status))
  if (status >= 500) return new HttpAgentError("unavailable", true, String(status))
  return new HttpAgentError("upstream_failed", false, String(status))
}

function requireEndpoint(endpoint: string | undefined): string {
  if (!endpoint || !URL.canParse(endpoint)) throw new HttpAgentError("not_configured", false)
  const parsed = new URL(endpoint)
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new HttpAgentError("invalid_request", false)
  }
  return parsed.toString()
}

function isAgentEventType(value: unknown): value is AgentEventInput["type"] {
  return typeof value === "string" && NEXUM_AGENT_EVENT_TYPES.some((type) => type === value)
}

function isTerminal(event: AgentEvent): boolean {
  return event.type === "agent.completed" || event.type === "agent.failed" || event.type === "agent.cancelled"
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function parseJSON(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    throw new HttpAgentError("protocol_error", false)
  }
}

function normalizePositiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : fallback
}

function normalizeNonNegativeInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : fallback
}

function wait(timeoutMs: number): Promise<void> {
  if (timeoutMs <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, timeoutMs))
}
