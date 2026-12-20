import {
  classifyNexumAgentError,
  createNexumAgentSession,
} from "@nexum/core"
import type { NexumAgentAdapter } from "@nexum/core"
import type {
  AgentAdapterErrorCode,
  AgentBinding,
  AgentEvent,
  AgentEventInput,
  AgentSessionIdentity,
} from "@nexum/protocol"

export type DeepSeekAcpNotification = {
  readonly id?: string | number
  readonly method: string
  readonly params?: Record<string, unknown>
}

export interface DeepSeekAcpTransport {
  readonly request: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  readonly notify: (method: string, params?: Record<string, unknown>) => Promise<void>
  readonly respond: (id: string | number, result: Record<string, unknown>) => Promise<void>
  readonly notifications: () => AsyncIterable<DeepSeekAcpNotification>
  readonly close?: () => Promise<void>
}

export interface DeepSeekAgentTransportFactoryOptions {
  readonly workingDirectory?: string
  readonly providerSessionID?: string
  readonly model?: string
  readonly reasoningEffort?: string
}

export type DeepSeekAgentTransportFactory = (
  options: DeepSeekAgentTransportFactoryOptions,
) => DeepSeekAcpTransport

export interface DeepSeekAcpStdioTransportOptions {
  readonly binary?: string
  readonly args?: readonly string[]
  readonly cwd?: string
  readonly env?: Record<string, string | undefined>
}

export interface DeepSeekAgentStartInput extends AgentSessionIdentity {
  readonly text: string
  readonly workingDirectory?: string
  readonly attempt?: number
  readonly model?: string
  readonly reasoningEffort?: string
}

export interface DeepSeekAgentSession {
  readonly providerSessionID: string
  readonly binding: AgentBinding
  readonly events: AsyncIterable<AgentEvent>
  readonly resolvePermission: (requestID: string, decision: "allow" | "deny") => Promise<void>
  readonly resolveQuestion: (requestID: string, answer: string) => Promise<void>
  readonly interrupt: () => Promise<void>
  readonly close: () => Promise<void>
}

export interface DeepSeekAgentAdapter extends NexumAgentAdapter {
  readonly start: (input: DeepSeekAgentStartInput) => Promise<DeepSeekAgentSession>
  readonly resume: (input: DeepSeekAgentStartInput & { readonly providerSessionID: string }) => Promise<DeepSeekAgentSession>
  readonly recover: (input: DeepSeekAgentStartInput & { readonly providerSessionID: string; readonly checkpointSummary: string }) => Promise<DeepSeekAgentSession>
}

export interface DeepSeekAgentAdapterOptions {
  readonly transportFactory: DeepSeekAgentTransportFactory
  readonly id?: string
  readonly displayName?: string
}

export class DeepSeekAgentError extends Error {
  readonly code: AgentAdapterErrorCode
  readonly retryable: boolean

  constructor(error: unknown) {
    const classified = classifyNexumAgentError(error)
    super(classified.message)
    this.name = "DeepSeekAgentError"
    this.code = classified.code
    this.retryable = classified.retryable
  }
}

type DeepSeekEventState = {
  readonly permissionRequests: Map<string, string | number>
  readonly questionRequests: Map<string, string | number>
}

export function createDeepSeekAcpStdioTransport(
  options: DeepSeekAcpStdioTransportOptions = {},
): DeepSeekAcpTransport {
  const child = Bun.spawn([options.binary ?? "dsh", ...(options.args ?? ["--profile", "acp"])], {
    cwd: options.cwd,
    env: options.env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  })
  const pending = new Map<string | number, {
    readonly resolve: (value: unknown) => void
    readonly reject: (error: Error) => void
  }>()
  const backlog: DeepSeekAcpNotification[] = []
  const subscribers = new Set<{
    readonly notifications: DeepSeekAcpNotification[]
    readonly waiters: Array<() => void>
  }>()
  let nextID = 1
  let exited = false
  let closed = false
  void readStdout(child.stdout)
  void child.exited.then(() => {
    exited = true
    const failure = new Error("DeepSeek ACP process closed")
    pending.forEach((request) => request.reject(failure))
    pending.clear()
    subscribers.forEach((subscriber) => subscriber.waiters.splice(0).forEach((wake) => wake()))
  })

  return {
    async request(method, params) {
      const id = nextID++
      const response = new Promise<unknown>((resolve, reject) => pending.set(id, { resolve, reject }))
      await writeMessage({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) })
      return response
    },
    async notify(method, params) {
      await writeMessage({ jsonrpc: "2.0", method, ...(params ? { params } : {}) })
    },
    async respond(id, result) {
      await writeMessage({ jsonrpc: "2.0", id, result })
    },
    notifications() {
      const subscriber = { notifications: backlog.splice(0), waiters: [] as Array<() => void> }
      subscribers.add(subscriber)
      return {
        [Symbol.asyncIterator]: async function*() {
          try {
            while (subscriber.notifications.length > 0 || !exited) {
              if (subscriber.notifications.length > 0) {
                yield subscriber.notifications.shift()!
                continue
              }
              await new Promise<void>((resolve) => subscriber.waiters.push(resolve))
            }
          } finally {
            subscribers.delete(subscriber)
          }
        },
      }
    },
    async close() {
      if (closed) return
      closed = true
      child.stdin.end()
      if (!exited) child.kill()
      await child.exited
    },
  }

  async function writeMessage(message: Record<string, unknown>): Promise<void> {
    if (closed) throw new Error("DeepSeek ACP process is closed")
    await child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  async function readStdout(stream: ReadableStream<Uint8Array>): Promise<void> {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    while (!exited) {
      const next = await reader.read()
      if (next.done) break
      buffer += decoder.decode(next.value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      lines.filter((line) => line.trim()).forEach((line) => handleMessage(line))
    }
    if (buffer.trim()) handleMessage(buffer)
  }

  function handleMessage(line: string): void {
    const message = parseMessage(line)
    if (!message) return
    const id = typeof message.id === "string" || typeof message.id === "number" ? message.id : undefined
    if (id !== undefined && ("result" in message || "error" in message)) {
      const request = pending.get(id)
      if (!request) return
      pending.delete(id)
      if (message.error) {
        request.reject(new Error("DeepSeek ACP request failed"))
        return
      }
      request.resolve(message.result)
      return
    }
    if (typeof message.method !== "string") return
    const params = recordValue(message.params)
    const notification = { ...(id === undefined ? {} : { id }), method: message.method, ...(params ? { params } : {}) }
    if (subscribers.size === 0) backlog.push(notification)
    subscribers.forEach((subscriber) => {
      subscriber.notifications.push(notification)
      subscriber.waiters.splice(0).forEach((wake) => wake())
    })
  }
}

export function createDeepSeekAcpStdioTransportFactory(
  options: DeepSeekAcpStdioTransportOptions = {},
): DeepSeekAgentTransportFactory {
  return () => createDeepSeekAcpStdioTransport(options)
}

export function createDeepSeekAgentAdapter(options: DeepSeekAgentAdapterOptions): DeepSeekAgentAdapter {
  return {
    descriptor: {
      id: options.id ?? "deepseek-local",
      displayName: options.displayName ?? "DeepSeek Local",
      adapterID: "deepseek-harness-acp",
      protocolVersion: "nexum.agent.v1",
      roles: ["orchestrator", "planner", "coder", "reviewer", "tester", "general"],
      capabilities: [
        "text", "reasoning", "streaming", "tool_calling", "code_edit", "terminal", "diff",
        "plan", "question", "approval", "resume", "structured_events",
      ],
      status: "available",
      transport: "local_process",
      metadata: { protocol: "acp.v1" },
    },
    async start(input) {
      const transport = options.transportFactory({
        ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {}),
        ...(input.model ? { model: input.model } : {}),
        ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {}),
      })
      await requestSafe(transport, "initialize", initializeParams())
      const response = await requestSafe(transport, "session/new", {
        cwd: input.workingDirectory,
        mcpServers: [],
      })
      const providerSessionID = readSessionID(response)
      await setOptions(transport, providerSessionID, input)
      return createSession(input, providerSessionID, transport)
    },
    async resume(input) {
      const transport = options.transportFactory({
        ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {}),
        providerSessionID: input.providerSessionID,
        ...(input.model ? { model: input.model } : {}),
        ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {}),
      })
      await requestSafe(transport, "initialize", initializeParams())
      const response = await requestSafe(transport, "session/resume", {
        sessionId: input.providerSessionID,
        cwd: input.workingDirectory,
        mcpServers: [],
      })
      const providerSessionID = readSessionID(response, input.providerSessionID)
      await setOptions(transport, providerSessionID, input)
      return createSession(input, providerSessionID, transport)
    },
    async recover(input) {
      try {
        return await this.resume(input)
      } catch {
        return this.start({
          taskID: input.taskID,
          dispatchID: input.dispatchID,
          agentID: input.agentID,
          text: input.checkpointSummary,
          ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {}),
          ...(input.attempt ? { attempt: input.attempt } : {}),
          ...(input.model ? { model: input.model } : {}),
          ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {}),
          ...(input.correlationID ? { correlationID: input.correlationID } : {}),
        })
      }
    },
  }

  function createSession(input: DeepSeekAgentStartInput, providerSessionID: string, transport: DeepSeekAcpTransport): DeepSeekAgentSession {
    let bindingStatus: AgentBinding["status"] = "active"
    let terminal = false
    let interrupted = false
    let closed = false
    const eventState: DeepSeekEventState = { permissionRequests: new Map(), questionRequests: new Map() }
    const session = createNexumAgentSession({
      taskID: input.taskID,
      dispatchID: input.dispatchID,
      agentID: input.agentID,
      providerSessionID,
      ...(input.correlationID ? { correlationID: input.correlationID } : {}),
    })

    return {
      providerSessionID,
      get binding() {
        return {
          dispatchID: input.dispatchID,
          taskID: input.taskID,
          agentID: input.agentID,
          providerSessionID,
          status: bindingStatus,
          checkpoint: { format: "deepseek.acp.v1", valueRef: `acp://session/${providerSessionID}` },
          updatedAt: new Date().toISOString(),
        }
      },
      events: {
        [Symbol.asyncIterator]: async function*() {
          const started = session.accept({ type: "agent.started", data: { attempt: input.attempt ?? 1 } })
          if (started) yield started
          const iterator = transport.notifications()[Symbol.asyncIterator]()
          const promptResponse = transport.request("session/prompt", {
            sessionId: providerSessionID,
            prompt: [{ type: "text", text: input.text }],
          }).then(
            (value) => ({ kind: "prompt" as const, value }),
            (error) => ({ kind: "error" as const, error }),
          )
          let nextUpdate = iterator.next().then(
            (result) => ({ kind: "update" as const, result }),
            (error) => ({ kind: "error" as const, error }),
          )
          try {
            while (!terminal) {
              const outcome = await Promise.race([promptResponse, nextUpdate])
              if (outcome.kind === "error") throw outcome.error
              if (outcome.kind === "prompt") {
                const event = session.accept(interrupted ? { type: "agent.cancelled", data: { result: "cancelled", reason: "DeepSeek ACP prompt cancelled" } } : toStopEvent(outcome.value))
                if (event) {
                  terminal = true
                  bindingStatus = event.type === "agent.completed" ? "closed" : event.type === "agent.cancelled" ? "closed" : "unavailable"
                  yield event
                }
                break
              }
              if (outcome.result.done) {
                const finalPrompt = await promptResponse
                if (finalPrompt.kind === "error") throw finalPrompt.error
                const event = session.accept(interrupted ? { type: "agent.cancelled", data: { result: "cancelled", reason: "DeepSeek ACP prompt cancelled" } } : toStopEvent(finalPrompt.value))
                if (event) {
                  terminal = true
                  bindingStatus = event.type === "agent.completed" ? "closed" : event.type === "agent.cancelled" ? "closed" : "unavailable"
                  yield event
                }
                break
              }
              const notification = outcome.result.value
              if (isForSession(notification, providerSessionID)) {
                for (const eventInput of toAgentEventInputs(notification, eventState, input.taskID)) {
                  const event = session.accept(eventInput)
                  if (!event) continue
                  yield event
                  if (isTerminalEvent(event)) {
                    terminal = true
                    bindingStatus = event.type === "agent.completed" ? "closed" : event.type === "agent.cancelled" ? "closed" : "unavailable"
                    break
                  }
                }
              }
              if (!terminal) nextUpdate = iterator.next().then(
                (result) => ({ kind: "update" as const, result }),
                (error) => ({ kind: "error" as const, error }),
              )
            }
          } catch (error) {
            if (!terminal) {
              const event = session.accept(interrupted || closed
                ? { type: "agent.cancelled", data: { result: "cancelled", reason: "DeepSeek ACP session closed" } }
                : { type: "agent.failed", data: { result: "failed", error: classifyNexumAgentError(error) } })
              if (event) {
                terminal = true
                bindingStatus = interrupted || closed ? "closed" : "unavailable"
                yield event
              }
            }
          } finally {
            await transport.close?.()
          }
        },
      },
      async resolvePermission(requestID, decision) {
        const requestIDValue = eventState.permissionRequests.get(requestID)
        if (requestIDValue === undefined) return
        await transport.respond(requestIDValue, { outcome: { outcome: "selected", optionId: decision === "allow" ? "allow-once" : "reject-once" } })
        eventState.permissionRequests.delete(requestID)
      },
      async resolveQuestion(questionID, answer) {
        const requestID = eventState.questionRequests.get(questionID)
        if (requestID === undefined) return
        await transport.respond(requestID, { outcome: { outcome: "selected", optionId: answer } })
        eventState.questionRequests.delete(questionID)
      },
      async interrupt() {
        if (terminal) return
        interrupted = true
        await transport.notify("session/cancel", { sessionId: providerSessionID })
      },
      async close() {
        if (closed) return
        closed = true
        bindingStatus = "closed"
        await transport.request("session/close", { sessionId: providerSessionID }).catch(() => undefined)
        await transport.close?.()
      },
    }
  }
}

function initializeParams(): Record<string, unknown> {
  return {
    protocolVersion: 1,
    clientInfo: { name: "nexum-agent-runtime", version: "0.0.1" },
    clientCapabilities: {},
  }
}

async function requestSafe(transport: DeepSeekAcpTransport, method: string, params: Record<string, unknown>): Promise<unknown> {
  try {
    return await transport.request(method, params)
  } catch (error) {
    throw new DeepSeekAgentError(error)
  }
}

async function setOptions(transport: DeepSeekAcpTransport, sessionID: string, input: DeepSeekAgentStartInput): Promise<void> {
  if (input.model) await requestSafe(transport, "session/set_config_option", { sessionId: sessionID, configId: "model", value: input.model })
  if (input.reasoningEffort) await requestSafe(transport, "session/set_config_option", { sessionId: sessionID, configId: "reasoning_effort", value: input.reasoningEffort })
}

function toAgentEventInputs(notification: DeepSeekAcpNotification, state: DeepSeekEventState, taskID: string): AgentEventInput[] {
  if (notification.method === "session/update") return toUpdateEvents(notification, taskID)
  if (notification.method === "session/request_permission") return toPermissionEvents(notification, state)
  return []
}

function toUpdateEvents(notification: DeepSeekAcpNotification, taskID: string): AgentEventInput[] {
  const params = notification.params ?? {}
  const update = recordValue(params.update)
  if (!update) return []
  const type = stringValue(update.sessionUpdate)
  const source = sourceEventID(notification)
  if (type === "agent_message_chunk") {
    const content = recordValue(update.content)
    const text = stringValue(content?.text)
    return text ? [{ type: "agent.message.delta", sourceEventID: source, data: { messageID: `deepseek:${stringValue(params.sessionId)}`, delta: text, format: "markdown" } }] : []
  }
  if (type === "agent_thought_chunk") {
    const content = recordValue(update.content)
    const text = stringValue(content?.text)
    return text ? [{ type: "agent.reasoning.delta", sourceEventID: source, data: { messageID: `deepseek:${stringValue(params.sessionId)}`, delta: text } }] : []
  }
  if (type === "tool_call") {
    const toolCallID = stringValue(update.toolCallId)
    if (!toolCallID) return []
    return [{ type: "agent.tool.started", sourceEventID: source, data: { toolCallID, name: stringValue(update.title) || "tool", ...(update.rawInput ? { inputSummary: summarize(update.rawInput) } : {}) } }]
  }
  if (type === "tool_call_update") {
    const toolCallID = stringValue(update.toolCallId)
    if (!toolCallID) return []
    const status = stringValue(update.status)
    if (status === "completed" || status === "failed" || status === "cancelled") {
      return [{ type: "agent.tool.completed", sourceEventID: source, data: { toolCallID, status: status === "cancelled" ? "cancelled" : status === "failed" ? "failed" : "completed" } }]
    }
    return [{ type: "agent.tool.updated", sourceEventID: source, data: { toolCallID, outputDelta: stringValue(update.rawOutput) || summarize(update.content), status: status === "waiting" ? "waiting" : "running" } }]
  }
  if (type === "plan") {
    const entries = Array.isArray(update.entries) ? update.entries : []
    const steps = entries.flatMap((entry) => {
      const value = recordValue(entry)
      const content = stringValue(value?.content)
      return content ? [content] : []
    })
    if (steps.length === 0) return []
    return [{ type: "agent.plan.updated", sourceEventID: source, data: { revision: 1, summary: steps.join("\n"), steps } }]
  }
  if (type === "usage_update") return [{ type: "agent.heartbeat", sourceEventID: source, data: { activity: "working" } }]
  if (type === "current_mode_update" || type === "config_option_update") return []
  return []
}

function toPermissionEvents(notification: DeepSeekAcpNotification, state: DeepSeekEventState): AgentEventInput[] {
  if (notification.id === undefined) return []
  const params = notification.params ?? {}
  const toolCall = recordValue(params.toolCall)
  const requestID = String(notification.id)
  const title = stringValue(toolCall?.title)
  if (title.toLowerCase().includes("question")) {
    state.questionRequests.set(requestID, notification.id)
    const options = Array.isArray(params.options)
      ? params.options.flatMap((option) => {
        const value = recordValue(option)
        const optionID = stringValue(value?.optionId)
        return optionID ? [optionID] : []
      })
      : []
    return [{ type: "agent.question.requested", sourceEventID: sourceEventID(notification), data: { questionID: requestID, prompt: title || "DeepSeek 需要你的回答", ...(options.length > 0 ? { options } : {}) } }]
  }
  state.permissionRequests.set(requestID, notification.id)
  return [{ type: "agent.permission.requested", sourceEventID: sourceEventID(notification), data: { requestID, scope: stringValue(toolCall?.kind) || "tool", description: title || "DeepSeek 请求执行工具" } }]
}

function toStopEvent(response: unknown): AgentEventInput {
  const stopReason = stringValue(recordValue(response)?.stopReason)
  if (!stopReason) return { type: "agent.failed", data: { result: "failed", error: classifyNexumAgentError(new Error("DeepSeek ACP protocol response missing stop reason")) } }
  if (stopReason === "cancelled" || stopReason === "canceled") return { type: "agent.cancelled", data: { result: "cancelled", reason: "DeepSeek ACP prompt cancelled" } }
  if (stopReason === "error" || stopReason === "failed") return { type: "agent.failed", data: { result: "failed", error: classifyNexumAgentError(recordValue(response)?.error ?? response) } }
  return { type: "agent.completed", data: { result: "completed" } }
}

function isForSession(notification: DeepSeekAcpNotification, sessionID: string): boolean {
  const current = stringValue(notification.params?.sessionId)
  return !current || current === sessionID
}

function isTerminalEvent(event: AgentEvent): boolean {
  return event.type === "agent.completed" || event.type === "agent.failed" || event.type === "agent.cancelled"
}

function readSessionID(response: unknown, fallback?: string): string {
  const value = recordValue(response)
  const sessionID = stringValue(value?.sessionId) || stringValue(value?.session_id) || fallback
  if (!sessionID) throw new DeepSeekAgentError(new Error("DeepSeek ACP session response missing session id"))
  return sessionID
}

function sourceEventID(notification: DeepSeekAcpNotification): string | undefined {
  if (notification.id !== undefined) return `deepseek:${String(notification.id)}`
  const update = recordValue(notification.params?.update)
  const id = stringValue(update?.toolCallId) || stringValue(notification.params?.sessionId)
  return id ? `deepseek:${notification.method}:${id}` : undefined
}

function parseMessage(line: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(line)
    return recordValue(value)
  } catch {
    return undefined
  }
}

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function summarize(value: unknown): string {
  if (typeof value === "string") return value
  if (!value || typeof value !== "object") return ""
  return JSON.stringify(value).slice(0, 1_024)
}
