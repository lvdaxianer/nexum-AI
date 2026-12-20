import {
  classifyNexumAgentError,
  createNexumAgentSession,
} from "@nexum/core"
import type {
  NexumAgentAdapter,
} from "@nexum/core"
import type {
  AgentBinding,
  AgentEvent,
  AgentEventInput,
  AgentSessionIdentity,
} from "@nexum/protocol"

export type CodexAppServerNotification = {
  readonly id?: string | number
  readonly method: string
  readonly params?: Record<string, unknown>
}

export interface CodexAppServerTransport {
  readonly request: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  readonly notify: (method: string, params?: Record<string, unknown>) => Promise<void>
  readonly respond: (id: string | number, result: Record<string, unknown>) => Promise<void>
  readonly notifications: () => AsyncIterable<CodexAppServerNotification>
  readonly close?: () => Promise<void>
}

export interface CodexAppServerStdioTransportOptions {
  readonly binary?: string
  readonly args?: readonly string[]
  readonly cwd?: string
  readonly env?: Record<string, string | undefined>
}

export interface CodexAgentStartInput extends AgentSessionIdentity {
  readonly text: string
  readonly workingDirectory?: string
  readonly attempt?: number
  readonly model?: string
}

export interface CodexAgentSession {
  readonly providerSessionID: string
  readonly binding: AgentBinding
  readonly events: AsyncIterable<AgentEvent>
  readonly resolvePermission: (requestID: string, decision: "allow" | "deny") => Promise<void>
  readonly resolveQuestion: (requestID: string, answer: string) => Promise<void>
  readonly interrupt: () => Promise<void>
  readonly close: () => Promise<void>
}

export interface CodexAgentAdapter extends NexumAgentAdapter {
  readonly start: (input: CodexAgentStartInput) => Promise<CodexAgentSession>
  readonly resume: (input: CodexAgentStartInput & { readonly providerSessionID: string }) => Promise<CodexAgentSession>
  readonly fork: (input: CodexAgentStartInput & { readonly providerSessionID: string; readonly lastSettledTurnID?: string }) => Promise<CodexAgentSession>
  readonly recover: (input: CodexAgentStartInput & { readonly providerSessionID: string; readonly checkpointSummary: string }) => Promise<CodexAgentSession>
}

export class CodexAgentResumeError extends Error {
  readonly code = "resume_unavailable" as const
  readonly retryable = false

  constructor() {
    super("Codex provider session cannot be resumed")
    this.name = "CodexAgentResumeError"
  }
}

export interface CodexAgentAdapterOptions {
  readonly transport: CodexAppServerTransport
  readonly id?: string
  readonly displayName?: string
}

export function createCodexAppServerStdioTransport(
  options: CodexAppServerStdioTransportOptions = {},
): CodexAppServerTransport {
  const child = Bun.spawn([options.binary ?? "codex", ...(options.args ?? ["app-server"])], {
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
  const backlog: CodexAppServerNotification[] = []
  const subscribers = new Set<{
    readonly notifications: CodexAppServerNotification[]
    readonly waiters: Array<() => void>
  }>()
  let nextID = 1
  let closed = false
  void readCodexStdout(child.stdout)
  void child.exited.then(() => {
    closed = true
    const failure = new Error("Codex app-server closed")
    pending.forEach((item) => item.reject(failure))
    pending.clear()
    subscribers.forEach((subscriber) => subscriber.waiters.splice(0).forEach((wake) => wake()))
  })

  return {
    async request(method, params) {
      const id = nextID++
      const response = new Promise<unknown>((resolve, reject) => pending.set(id, { resolve, reject }))
      await writeCodexMessage({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) })
      return response
    },
    async notify(method, params) {
      await writeCodexMessage({ jsonrpc: "2.0", method, ...(params ? { params } : {}) })
    },
    async respond(id, result) {
      await writeCodexMessage({ jsonrpc: "2.0", id, result })
    },
    notifications() {
      const subscriber = { notifications: backlog.splice(0), waiters: [] as Array<() => void> }
      subscribers.add(subscriber)
      return {
        [Symbol.asyncIterator]: async function*() {
          try {
            while (subscriber.notifications.length > 0 || !closed) {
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
      child.kill()
      await child.exited
    },
  }

  async function writeCodexMessage(message: Record<string, unknown>): Promise<void> {
    if (closed) throw new Error("Codex app-server is closed")
    await child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  async function readCodexStdout(stream: ReadableStream<Uint8Array>): Promise<void> {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    while (!closed) {
      const next = await reader.read()
      if (next.done) break
      buffer += decoder.decode(next.value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      lines.filter((line) => line.trim()).forEach((line) => handleCodexMessage(line))
    }
    if (buffer.trim()) handleCodexMessage(buffer)
  }

  function handleCodexMessage(line: string): void {
    let message: Record<string, unknown>
    try {
      const parsed = JSON.parse(line)
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return
      message = parsed as Record<string, unknown>
    } catch {
      return
    }
    const id = typeof message.id === "string" || typeof message.id === "number" ? message.id : undefined
    if (id !== undefined && ("result" in message || "error" in message)) {
      const request = pending.get(id)
      if (!request) return
      pending.delete(id)
      if (message.error && typeof message.error === "object") {
        request.reject(new Error("Codex app-server request failed"))
        return
      }
      request.resolve(message.result)
      return
    }
    if (typeof message.method !== "string") return
    const params = message.params && typeof message.params === "object" && !Array.isArray(message.params)
      ? message.params as Record<string, unknown>
      : undefined
    const notification = {
      ...(id === undefined ? {} : { id }),
      method: message.method,
      ...(params ? { params } : {}),
    }
    if (subscribers.size === 0) backlog.push(notification)
    subscribers.forEach((subscriber) => {
      subscriber.notifications.push(notification)
      subscriber.waiters.splice(0).forEach((wake) => wake())
    })
  }
}

export function createCodexAgentAdapter(options: CodexAgentAdapterOptions): CodexAgentAdapter {
  let initialized = false

  return {
    descriptor: {
      id: options.id ?? "codex-local",
      displayName: options.displayName ?? "Codex Local",
      adapterID: "codex-app-server",
      protocolVersion: "nexum.agent.v1",
      roles: ["orchestrator", "planner", "coder", "reviewer", "tester", "general"],
      capabilities: [
        "text", "reasoning", "streaming", "tool_calling", "code_edit", "terminal", "diff",
        "plan", "question", "approval", "resume", "fork", "structured_events",
      ],
      status: "available",
      transport: "local_process",
      metadata: { protocol: "codex-app-server" },
    },
    async start(input) {
      await initialize()
      const response = await options.transport.request("thread/start", {
        ...(input.workingDirectory ? { cwd: input.workingDirectory } : {}),
        ...(input.model ? { model: input.model } : {}),
      })
      return createSession(input, readNestedID(response, "thread"))
    },
    async resume(input) {
      await initialize()
      try {
        const response = await options.transport.request("thread/resume", { threadId: input.providerSessionID })
        return createSession(input, readNestedID(response, "thread"))
      } catch {
        throw new CodexAgentResumeError()
      }
    },
    async fork(input) {
      await initialize()
      const response = await options.transport.request("thread/fork", {
        threadId: input.providerSessionID,
        ...(input.lastSettledTurnID ? { lastTurnId: input.lastSettledTurnID } : {}),
      })
      return createSession(input, readNestedID(response, "thread"))
    },
    async recover(input) {
      try {
        return await this.resume(input)
      } catch (error) {
        if (!(error instanceof CodexAgentResumeError)) throw error
        return this.start({
          taskID: input.taskID,
          dispatchID: input.dispatchID,
          agentID: input.agentID,
          text: input.checkpointSummary,
          ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {}),
          ...(input.attempt ? { attempt: input.attempt } : {}),
          ...(input.model ? { model: input.model } : {}),
          ...(input.correlationID ? { correlationID: input.correlationID } : {}),
        })
      }
    },
  }

  async function initialize(): Promise<void> {
    if (initialized) return
    await options.transport.request("initialize", {
      clientInfo: { name: "nexum-agent-runtime", version: "0.0.1" },
    })
    await options.transport.notify("initialized", {})
    initialized = true
  }

  function createSession(input: CodexAgentStartInput, providerSessionID: string): CodexAgentSession {
    let turnID: string | undefined
    let bindingStatus: AgentBinding["status"] = "active"
    let lastAcceptedInputID: string | undefined
    let lastSettledTurnID: string | undefined
    const pendingPermissions = new Map<string, string | number>()
    const pendingQuestions = new Map<string, string | number>()
    const identity: AgentSessionIdentity = {
      taskID: input.taskID,
      dispatchID: input.dispatchID,
      agentID: input.agentID,
      providerSessionID,
      ...(input.correlationID ? { correlationID: input.correlationID } : {}),
    }
    const session = createNexumAgentSession(identity)

    return {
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
          checkpoint: { format: "codex.thread.v1", valueRef: `codex://thread/${providerSessionID}` },
          updatedAt: new Date().toISOString(),
        }
      },
      events: {
        [Symbol.asyncIterator]: async function*() {
          const started = session.accept({
            type: "agent.started",
            data: { attempt: input.attempt ?? 1 },
          })
          if (started) yield started
          try {
            const notificationStream = options.transport.notifications()
            const response = await options.transport.request("turn/start", {
              threadId: providerSessionID,
              input: [{ type: "text", text: input.text }],
              ...(input.workingDirectory ? { cwd: input.workingDirectory } : {}),
              ...(input.model ? { model: input.model } : {}),
            })
            turnID = readNestedID(response, "turn")
            lastAcceptedInputID = turnID
            for await (const notification of notificationStream) {
              if (!isForSession(notification, providerSessionID, turnID)) continue
              const inputEvent = toAgentEventInput(notification, pendingPermissions, pendingQuestions, input.taskID)
              if (!inputEvent) continue
              const event = session.accept(inputEvent)
              if (event) yield event
              if (event?.type === "agent.completed" || event?.type === "agent.failed" || event?.type === "agent.cancelled") {
                lastSettledTurnID = turnID
                bindingStatus = event.type === "agent.completed" ? "closed" : event.type === "agent.cancelled" ? "closed" : "unavailable"
              }
              if (isTerminalEvent(event)) return
            }
          } catch (error) {
            const event = session.accept({
              type: "agent.failed",
              data: { result: "failed", error: classifyNexumAgentError(error) },
            })
            if (event) yield event
          }
        },
      },
      async resolvePermission(requestID, decision) {
        const requestIDValue = pendingPermissions.get(requestID)
        if (requestIDValue === undefined) return
        await options.transport.respond(requestIDValue, { decision: decision === "allow" ? "accept" : "decline" })
        pendingPermissions.delete(requestID)
      },
      async resolveQuestion(requestID, answer) {
        const requestIDValue = pendingQuestions.get(requestID)
        if (requestIDValue === undefined) return
        await options.transport.respond(requestIDValue, { answer })
        pendingQuestions.delete(requestID)
      },
      async interrupt() {
        if (!turnID) return
        await options.transport.request("turn/interrupt", { threadId: providerSessionID, turnId: turnID })
      },
      async close() {
        bindingStatus = "closed"
        await options.transport.close?.()
      },
    }
  }
}

function toAgentEventInput(
  notification: CodexAppServerNotification,
  pendingPermissions: Map<string, string | number>,
  pendingQuestions: Map<string, string | number>,
  taskID: string,
): AgentEventInput | undefined {
  const params = notification.params ?? {}
  if (notification.method === "item/agentMessage/delta") {
    const messageID = stringValue(params.itemId)
    const delta = stringValue(params.delta)
    if (!messageID || !delta) return undefined
    return {
      type: "agent.message.delta",
      sourceEventID: sourceEventID(notification),
      data: { messageID, delta, format: "markdown" },
    }
  }
  if (notification.method === "item/reasoning/summaryTextDelta") {
    const messageID = stringValue(params.itemId)
    const delta = stringValue(params.delta)
    if (!messageID || !delta) return undefined
    return { type: "agent.reasoning.delta", sourceEventID: sourceEventID(notification), data: { messageID, delta } }
  }
  if (notification.method === "item/started") return toToolStarted(notification)
  if (notification.method === "item/completed") return toToolCompleted(notification)
  if (notification.method === "item/commandExecution/outputDelta") {
    const toolCallID = stringValue(params.itemId)
    const outputDelta = stringValue(params.delta)
    if (!toolCallID) return undefined
    return {
      type: "agent.tool.updated",
      sourceEventID: sourceEventID(notification),
      data: { toolCallID, outputDelta, status: "running" },
    }
  }
  if (notification.method === "item/fileChange/outputDelta") {
    const toolCallID = stringValue(params.itemId)
    const outputDelta = stringValue(params.delta)
    if (!toolCallID) return undefined
    return {
      type: "agent.tool.updated",
      sourceEventID: sourceEventID(notification),
      data: { toolCallID, outputDelta, status: "running" },
    }
  }
  if (notification.method === "item/commandExecution/requestApproval") {
    if (notification.id === undefined) return undefined
    const requestID = String(notification.id)
    pendingPermissions.set(requestID, notification.id)
    return {
      type: "agent.permission.requested",
      sourceEventID: sourceEventID(notification),
      data: {
        requestID,
        scope: "commandExecution",
        description: stringValue(params.reason) || "Codex 请求执行命令",
      },
    }
  }
  if (notification.method === "item/plan/delta") {
    const delta = stringValue(params.delta)
    if (!delta) return undefined
    return {
      type: "agent.plan.updated",
      sourceEventID: sourceEventID(notification),
      data: { revision: numberValue(params.revision, 1), summary: delta, steps: [delta] },
    }
  }
  if (notification.method === "item/tool/call") {
    if (notification.id === undefined) return undefined
    const name = stringValue(params.name) || stringValue(params.toolName)
    if (!name.toLowerCase().includes("question") && !name.toLowerCase().includes("user_input")) return undefined
    const requestID = String(notification.id)
    pendingQuestions.set(requestID, notification.id)
    return {
      type: "agent.question.requested",
      sourceEventID: sourceEventID(notification),
      data: {
        questionID: requestID,
        prompt: stringValue(params.prompt) || "Codex 需要你的回答",
        ...(Array.isArray(params.options)
          ? { options: params.options.filter((item): item is string => typeof item === "string") }
          : {}),
      },
    }
  }
  if (notification.method === "turn/diff/updated") {
    const diff = stringValue(params.diff)
    const turnID = stringValue(params.turnId) || "current"
    if (!diff) return undefined
    return {
      type: "agent.artifact.created",
      sourceEventID: sourceEventID(notification),
      data: {
        artifact: {
          id: `codex:${turnID}:diff`,
          taskID,
          kind: "diff",
          mediaType: "text/x-diff",
          contentRef: `codex://turn/${turnID}/diff`,
          summary: diff.slice(0, 1_024),
          createdAt: new Date().toISOString(),
        },
      },
    }
  }
  if (notification.method === "turn/completed") {
    const turn = recordValue(params.turn)
    const status = stringValue(turn?.status)
    if (status === "completed") {
      return { type: "agent.completed", sourceEventID: sourceEventID(notification), data: { result: "completed" } }
    }
    if (status === "interrupted") {
      return {
        type: "agent.cancelled",
        sourceEventID: sourceEventID(notification),
        data: { result: "cancelled", reason: "Codex turn interrupted" },
      }
    }
    return {
      type: "agent.failed",
      sourceEventID: sourceEventID(notification),
      data: { result: "failed", error: classifyNexumAgentError(turn?.error ?? { code: "upstream_failed" }) },
    }
  }
  return undefined
}

function toToolStarted(notification: CodexAppServerNotification): AgentEventInput | undefined {
  const item = recordValue(notification.params?.item)
  if (!item || !isToolItem(stringValue(item.type))) return undefined
  const toolCallID = stringValue(item.id)
  if (!toolCallID) return undefined
  return {
    type: "agent.tool.started",
    sourceEventID: sourceEventID(notification),
    data: {
      toolCallID,
      name: stringValue(item.type) === "commandExecution" ? "command" : "file_change",
      ...(stringValue(item.command) ? { inputSummary: stringValue(item.command) } : {}),
    },
  }
}

function toToolCompleted(notification: CodexAppServerNotification): AgentEventInput | undefined {
  const item = recordValue(notification.params?.item)
  if (!item || !isToolItem(stringValue(item.type))) return undefined
  const toolCallID = stringValue(item.id)
  if (!toolCallID) return undefined
  const status = stringValue(item.status)
  return {
    type: "agent.tool.completed",
    sourceEventID: sourceEventID(notification),
    data: { toolCallID, status: status === "failed" ? "failed" : status === "cancelled" ? "cancelled" : "completed" },
  }
}

function isForSession(
  notification: CodexAppServerNotification,
  providerSessionID: string,
  turnID: string | undefined,
): boolean {
  const params = notification.params ?? {}
  const threadID = stringValue(params.threadId)
  const notificationTurnID = stringValue(params.turnId) || stringValue(recordValue(params.turn)?.id)
  if (threadID && threadID !== providerSessionID) return false
  return !turnID || !notificationTurnID || notificationTurnID === turnID
}

function isTerminalEvent(event: AgentEvent | undefined): boolean {
  return event?.type === "agent.completed" || event?.type === "agent.failed" || event?.type === "agent.cancelled"
}

function readNestedID(value: unknown, key: string): string {
  const record = recordValue(value)
  const nested = recordValue(record?.[key])
  const id = stringValue(nested?.id)
  if (!id) throw new Error(`Codex ${key} response missing id`)
  return id
}

function sourceEventID(notification: CodexAppServerNotification): string | undefined {
  if (notification.id !== undefined) return `codex:${String(notification.id)}`
  const params = notification.params ?? {}
  const itemID = stringValue(params.itemId)
  return itemID ? `codex:${notification.method}:${itemID}` : undefined
}

function isToolItem(type: string): boolean {
  return type === "commandExecution" || type === "fileChange"
}

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : fallback
}
