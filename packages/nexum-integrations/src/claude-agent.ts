import {
  classifyNexumAgentError,
  createNexumAgentSession,
} from "@nexum/core"
import type { NexumAgentAdapter } from "@nexum/core"
import type {
  AgentBinding,
  AgentEvent,
  AgentEventInput,
  AgentSessionIdentity,
} from "@nexum/protocol"

export type ClaudeStreamJsonMessage = Readonly<Record<string, unknown>>

export interface ClaudeAgentTransport {
  readonly send: (message: ClaudeStreamJsonMessage) => Promise<void>
  readonly notifications: () => AsyncIterable<ClaudeStreamJsonMessage>
  readonly interrupt?: () => Promise<void>
  readonly close?: () => Promise<void>
}

export interface ClaudeAgentTransportFactoryOptions {
  readonly workingDirectory?: string
  readonly providerSessionID?: string
  readonly model?: string
}

export type ClaudeAgentTransportFactory = (
  options: ClaudeAgentTransportFactoryOptions,
) => ClaudeAgentTransport

export interface ClaudeStreamJsonStdioTransportOptions {
  readonly binary?: string
  readonly args?: readonly string[]
  readonly cwd?: string
  readonly env?: Record<string, string | undefined>
  readonly providerSessionID?: string
  readonly model?: string
}

export interface ClaudeAgentStartInput extends AgentSessionIdentity {
  readonly text: string
  readonly workingDirectory?: string
  readonly attempt?: number
  readonly model?: string
}

export interface ClaudeAgentSession {
  readonly providerSessionID: string
  readonly binding: AgentBinding
  readonly events: AsyncIterable<AgentEvent>
  readonly resolvePermission: (requestID: string, decision: "allow" | "deny") => Promise<void>
  readonly resolveQuestion: (requestID: string, answer: string) => Promise<void>
  readonly interrupt: () => Promise<void>
  readonly close: () => Promise<void>
}

export interface ClaudeAgentAdapter extends NexumAgentAdapter {
  readonly start: (input: ClaudeAgentStartInput) => Promise<ClaudeAgentSession>
  readonly resume: (input: ClaudeAgentStartInput & { readonly providerSessionID: string }) => Promise<ClaudeAgentSession>
  readonly recover: (input: ClaudeAgentStartInput & { readonly providerSessionID: string; readonly checkpointSummary: string }) => Promise<ClaudeAgentSession>
}

export interface ClaudeAgentAdapterOptions {
  readonly transportFactory: ClaudeAgentTransportFactory
  readonly id?: string
  readonly displayName?: string
}

type ClaudeEventState = {
  readonly toolCalls: Map<number, string>
  streamedText: boolean
}

export function createClaudeStreamJsonStdioTransport(
  options: ClaudeStreamJsonStdioTransportOptions = {},
): ClaudeAgentTransport {
  const args = options.args ?? [
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    ...(options.providerSessionID ? ["--resume", options.providerSessionID] : []),
    ...(options.model ? ["--model", options.model] : []),
  ]
  const child = Bun.spawn([options.binary ?? "claude", ...args], {
    cwd: options.cwd,
    env: options.env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  })
  const backlog: ClaudeStreamJsonMessage[] = []
  const subscribers = new Set<{
    readonly messages: ClaudeStreamJsonMessage[]
    readonly waiters: Array<() => void>
  }>()
  let exited = false
  let closed = false
  void readStdout(child.stdout)
  void child.exited.then(() => {
    exited = true
    subscribers.forEach((subscriber) => subscriber.waiters.splice(0).forEach((wake) => wake()))
  })

  return {
    async send(message) {
      if (closed) throw new Error("Claude stream-json process is closed")
      await child.stdin.write(`${JSON.stringify(message)}\n`)
    },
    notifications() {
      const subscriber = { messages: backlog.splice(0), waiters: [] as Array<() => void> }
      subscribers.add(subscriber)
      return {
        [Symbol.asyncIterator]: async function*() {
          try {
            while (subscriber.messages.length > 0 || !exited) {
              if (subscriber.messages.length > 0) {
                yield subscriber.messages.shift()!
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
    async interrupt() {
      if (closed || exited) return
      child.kill("SIGINT")
      await child.exited
    },
    async close() {
      if (closed) return
      closed = true
      child.stdin.end()
      if (!exited) child.kill()
      await child.exited
    },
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
      lines.filter((line) => line.trim()).forEach((line) => publish(line))
    }
    if (buffer.trim()) publish(buffer)
  }

  function publish(line: string): void {
    const message = parseMessage(line)
    if (!message) return
    if (subscribers.size === 0) backlog.push(message)
    subscribers.forEach((subscriber) => {
      subscriber.messages.push(message)
      subscriber.waiters.splice(0).forEach((wake) => wake())
    })
  }
}

export function createClaudeStreamJsonStdioTransportFactory(
  options: Omit<ClaudeStreamJsonStdioTransportOptions, "providerSessionID" | "model" | "cwd"> = {},
): ClaudeAgentTransportFactory {
  return (input) => createClaudeStreamJsonStdioTransport({
    ...options,
    ...(input.workingDirectory ? { cwd: input.workingDirectory } : {}),
    ...(input.providerSessionID ? { providerSessionID: input.providerSessionID } : {}),
    ...(input.model ? { model: input.model } : {}),
  })
}

export function createClaudeAgentAdapter(options: ClaudeAgentAdapterOptions): ClaudeAgentAdapter {
  return {
    descriptor: {
      id: options.id ?? "claude-local",
      displayName: options.displayName ?? "Claude Local",
      adapterID: "claude-stream-json",
      protocolVersion: "nexum.agent.v1",
      roles: ["orchestrator", "planner", "coder", "reviewer", "tester", "general"],
      capabilities: [
        "text", "reasoning", "streaming", "tool_calling", "code_edit", "terminal", "diff",
        "plan", "question", "approval", "resume", "structured_events",
      ],
      status: "available",
      transport: "local_process",
      metadata: { protocol: "claude-stream-json" },
    },
    async start(input) {
      return createSession(input, options.transportFactory({
        ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {}),
        ...(input.model ? { model: input.model } : {}),
      }))
    },
    async resume(input) {
      return createSession(input, options.transportFactory({
        ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {}),
        providerSessionID: input.providerSessionID,
        ...(input.model ? { model: input.model } : {}),
      }))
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
          ...(input.correlationID ? { correlationID: input.correlationID } : {}),
        })
      }
    },
  }

  function createSession(input: ClaudeAgentStartInput, transport: ClaudeAgentTransport): ClaudeAgentSession {
    let providerSessionID = input.providerSessionID ?? `claude:${input.dispatchID}`
    let bindingStatus: AgentBinding["status"] = "active"
    let terminal = false
    let interrupted = false
    let closed = false
    const pendingPermissions = new Set<string>()
    const pendingQuestions = new Set<string>()
    const eventState: ClaudeEventState = { toolCalls: new Map(), streamedText: false }
    const session = createNexumAgentSession({
      taskID: input.taskID,
      dispatchID: input.dispatchID,
      agentID: input.agentID,
      providerSessionID,
      ...(input.correlationID ? { correlationID: input.correlationID } : {}),
    })

    return {
      get providerSessionID() {
        return providerSessionID
      },
      get binding() {
        return {
          dispatchID: input.dispatchID,
          taskID: input.taskID,
          agentID: input.agentID,
          providerSessionID,
          status: bindingStatus,
          checkpoint: { format: "claude.session.v1", valueRef: `claude://session/${providerSessionID}` },
          updatedAt: new Date().toISOString(),
        }
      },
      events: {
        [Symbol.asyncIterator]: async function*() {
          const started = session.accept({ type: "agent.started", data: { attempt: input.attempt ?? 1 } })
          if (started) yield started
          try {
            await transport.send({ type: "user", message: { role: "user", content: input.text } })
            for await (const message of transport.notifications()) {
              const nextSessionID = stringValue(message.session_id)
              if (nextSessionID) providerSessionID = nextSessionID
              for (const eventInput of toAgentEventInputs(message, eventState, input.taskID)) {
                if (eventInput.type === "agent.permission.requested") pendingPermissions.add(eventInput.data.requestID)
                if (eventInput.type === "agent.question.requested") pendingQuestions.add(eventInput.data.questionID)
                const event = session.accept(eventInput)
                if (!event) continue
                yield event
                if (isTerminalEvent(event)) {
                  terminal = true
                  bindingStatus = event.type === "agent.completed" ? "closed" : event.type === "agent.cancelled" ? "closed" : "unavailable"
                  return
                }
              }
            }
            if (terminal) return
            const event = session.accept(interrupted || closed
              ? { type: "agent.cancelled", data: { result: "cancelled", reason: "Claude stream closed" } }
              : { type: "agent.failed", data: { result: "failed", error: classifyNexumAgentError(new Error("Claude stream disconnected")) } })
            if (event) {
              terminal = true
              bindingStatus = interrupted || closed ? "closed" : "unavailable"
              yield event
            }
          } catch (error) {
            if (terminal) return
            const event = session.accept(interrupted || closed
              ? { type: "agent.cancelled", data: { result: "cancelled", reason: "Claude stream closed" } }
              : { type: "agent.failed", data: { result: "failed", error: classifyNexumAgentError(error) } })
            if (event) {
              terminal = true
              bindingStatus = interrupted || closed ? "closed" : "unavailable"
              yield event
            }
          } finally {
            await transport.close?.()
          }
        },
      },
      async resolvePermission(requestID, decision) {
        if (!pendingPermissions.has(requestID)) return
        await transport.send({
          type: "control_response",
          response: {
            request_id: requestID,
            subtype: "success",
            response: { behavior: decision === "allow" ? "allow" : "deny" },
          },
        })
        pendingPermissions.delete(requestID)
      },
      async resolveQuestion(requestID, answer) {
        if (!pendingQuestions.has(requestID)) return
        await transport.send({
          type: "control_response",
          response: {
            request_id: requestID,
            subtype: "success",
            response: { behavior: "allow", answer },
          },
        })
        pendingQuestions.delete(requestID)
      },
      async interrupt() {
        if (terminal) return
        interrupted = true
        await transport.interrupt?.()
      },
      async close() {
        if (closed) return
        closed = true
        bindingStatus = "closed"
        await transport.close?.()
      },
    }
  }
}

function toAgentEventInputs(
  message: ClaudeStreamJsonMessage,
  state: ClaudeEventState,
  taskID: string,
): AgentEventInput[] {
  const type = stringValue(message.type)
  if (type === "system") return toSystemEvents(message, taskID)
  if (type === "stream_event") return toStreamEvents(message, state)
  if (type === "assistant") return toContentEvents(recordValue(message.message), message, state)
  if (type === "user") return toContentEvents(recordValue(message.message), message, state)
  if (type === "control_request") return toControlEvents(message)
  if (type === "result") return [toResultEvent(message)]
  if (type === "error") {
    return [{ type: "agent.failed", sourceEventID: sourceEventID(message), data: { result: "failed", error: classifyNexumAgentError(message.error ?? message) } }]
  }
  return []
}

function toSystemEvents(message: ClaudeStreamJsonMessage, taskID: string): AgentEventInput[] {
  const subtype = stringValue(message.subtype)
  const source = sourceEventID(message)
  if (subtype === "task_started") {
    const taskIDValue = stringValue(message.task_id) || stringValue(message.id)
    if (!taskIDValue) return []
    return [{ type: "agent.tool.started", sourceEventID: source, data: { toolCallID: taskIDValue, name: "subagent" } }]
  }
  if (subtype === "task_progress") {
    const taskIDValue = stringValue(message.task_id) || stringValue(message.id)
    if (!taskIDValue) return []
    return [{ type: "agent.tool.updated", sourceEventID: source, data: { toolCallID: taskIDValue, outputDelta: stringValue(message.description) || stringValue(message.output), status: "running" } }]
  }
  if (subtype === "task_notification") {
    const taskIDValue = stringValue(message.task_id) || stringValue(message.id)
    if (!taskIDValue) return []
    return [{ type: "agent.tool.completed", sourceEventID: source, data: { toolCallID: taskIDValue, status: stringValue(message.status) === "failed" ? "failed" : "completed" } }]
  }
  if (subtype === "permission_denied") {
    const requestID = stringValue(message.request_id) || `claude:${taskID}:permission`
    return [{ type: "agent.permission.resolved", sourceEventID: source, data: { requestID, decision: "deny" } }]
  }
  return []
}

function toStreamEvents(message: ClaudeStreamJsonMessage, state: ClaudeEventState): AgentEventInput[] {
  const event = recordValue(message.event)
  if (!event) return []
  const source = sourceEventID(message)
  const eventType = stringValue(event.type)
  const index = numberValue(event.index, -1)
  const messageID = stringValue(recordValue(event.message)?.id) || stringValue(event.message_id) || `claude-message:${index}`
  if (eventType === "content_block_start") {
    const block = recordValue(event.content_block)
    if (stringValue(block?.type) !== "tool_use") return []
    const toolCallID = stringValue(block?.id)
    if (!toolCallID) return []
    if (index >= 0) state.toolCalls.set(index, toolCallID)
    return [{ type: "agent.tool.started", sourceEventID: source, data: { toolCallID, name: stringValue(block?.name) || "tool" } }]
  }
  if (eventType !== "content_block_delta") return []
  const delta = recordValue(event.delta)
  if (!delta) return []
  if (stringValue(delta.type) === "text_delta") {
    const text = stringValue(delta.text)
    if (text) state.streamedText = true
    return text ? [{ type: "agent.message.delta", sourceEventID: source, data: { messageID, delta: text, format: "markdown" } }] : []
  }
  if (stringValue(delta.type) === "thinking_delta") {
    const text = stringValue(delta.thinking)
    return text ? [{ type: "agent.reasoning.delta", sourceEventID: source, data: { messageID, delta: text } }] : []
  }
  if (stringValue(delta.type) === "input_json_delta") {
    const toolCallID = state.toolCalls.get(index)
    if (!toolCallID) return []
    return [{ type: "agent.tool.updated", sourceEventID: source, data: { toolCallID, outputDelta: stringValue(delta.partial_json), status: "running" } }]
  }
  return []
}

function toContentEvents(
  message: Record<string, unknown> | undefined,
  envelope: ClaudeStreamJsonMessage,
  state: ClaudeEventState,
): AgentEventInput[] {
  const content = message?.content
  if (!Array.isArray(content)) return []
  const blocks: readonly unknown[] = content
  const messageID = stringValue(message?.id) || sourceEventID(envelope) || "claude-message"
  return blocks.flatMap((block, index): AgentEventInput[] => {
    const value = recordValue(block)
    if (!value) return []
    const type = stringValue(value.type)
    if (type === "text") {
      const text = stringValue(value.text)
      if (state.streamedText) return []
      return text ? [{ type: "agent.message.delta", sourceEventID: sourceEventID(envelope), data: { messageID, delta: text, format: "markdown" } }] : []
    }
    if (type === "thinking") {
      const text = stringValue(value.thinking)
      return text ? [{ type: "agent.reasoning.delta", sourceEventID: sourceEventID(envelope), data: { messageID, delta: text } }] : []
    }
    if (type === "tool_use") {
      const toolCallID = stringValue(value.id)
      if (!toolCallID) return []
      state.toolCalls.set(index, toolCallID)
      return [{ type: "agent.tool.started", sourceEventID: sourceEventID(envelope), data: { toolCallID, name: stringValue(value.name) || "tool" } }]
    }
    if (type === "tool_result") {
      const toolCallID = stringValue(value.tool_use_id)
      if (!toolCallID) return []
      return [{ type: "agent.tool.completed", sourceEventID: sourceEventID(envelope), data: { toolCallID, status: value.is_error === true ? "failed" : "completed" } }]
    }
    return []
  })
}

function toControlEvents(message: ClaudeStreamJsonMessage): AgentEventInput[] {
  const request = recordValue(message.request) ?? {}
  const requestID = stringValue(message.request_id) || stringValue(request.request_id)
  const subtype = stringValue(request.subtype)
  if (!requestID || subtype !== "can_use_tool") return []
  const toolName = stringValue(request.tool_name)
  if (toolName.toLowerCase() === "askuserquestion") {
    const input = recordValue(request.input)
    const questions = Array.isArray(input?.questions) ? input.questions : []
    const question = recordValue(questions[0])
    const options = Array.isArray(question?.options)
      ? question.options.flatMap((option) => {
        const value = recordValue(option)
        const label = stringValue(value?.label)
        return label ? [label] : []
      })
      : []
    return [{ type: "agent.question.requested", sourceEventID: sourceEventID(message), data: { questionID: requestID, prompt: stringValue(question?.question) || "Claude 需要你的回答", ...(options.length > 0 ? { options } : {}) } }]
  }
  return [{ type: "agent.permission.requested", sourceEventID: sourceEventID(message), data: { requestID, scope: toolName || "tool", description: `Claude 请求使用 ${toolName || "工具"}` } }]
}

function toResultEvent(message: ClaudeStreamJsonMessage): AgentEventInput {
  const subtype = stringValue(message.subtype)
  if (subtype === "cancelled" || subtype === "interrupted") {
    return { type: "agent.cancelled", sourceEventID: sourceEventID(message), data: { result: "cancelled", reason: "Claude run cancelled" } }
  }
  if (message.is_error === true || subtype === "error" || subtype === "failed") {
    return { type: "agent.failed", sourceEventID: sourceEventID(message), data: { result: "failed", error: classifyNexumAgentError(message.error ?? message) } }
  }
  return { type: "agent.completed", sourceEventID: sourceEventID(message), data: { result: "completed", ...(stringValue(message.result) ? { summary: stringValue(message.result) } : {}) } }
}

function parseMessage(line: string): ClaudeStreamJsonMessage | undefined {
  try {
    const value: unknown = JSON.parse(line)
    return recordValue(value)
  } catch {
    return undefined
  }
}

function sourceEventID(message: ClaudeStreamJsonMessage): string | undefined {
  const value = stringValue(message.uuid) || stringValue(message.event_id) || stringValue(message.id)
  return value ? `claude:${value}` : undefined
}

function isTerminalEvent(event: AgentEvent): boolean {
  return event.type === "agent.completed" || event.type === "agent.failed" || event.type === "agent.cancelled"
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
