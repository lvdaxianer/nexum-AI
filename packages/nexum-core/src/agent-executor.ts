/**
 * Nexum Core 的 Agent 执行桥。
 *
 * Registry 只负责发现和解析适配器；本模块把统一 Provider Session 接到
 * Runtime EventSink，并在终态时结算 Dispatch。厂商 CLI、SDK 和协议解析都
 * 留在 Integration 层，Core 只看到 AgentExecutionInput/AgentRuntimeSession。
 */

import type {
  AgentAdapterError,
  AgentArtifact,
  AgentEvent,
  AgentExecutionInput,
  AgentRecoveryAction,
  AgentRuntimeSession,
  AgentSessionIdentity,
} from "@nexum/protocol"
import type { EventSink, RuntimeEventInput } from "./index.js"
import { classifyNexumAgentError, createNexumAgentSession } from "./agent-session.js"
import { createNexumAgentEventBuffer } from "./agent-event-buffer.js"
import { projectNexumAgentEvent } from "./agent-event-projector.js"
import type { NexumAgentCoordinator, NexumAgentDispatchSettlement, NexumAgentSettlementResult } from "./agent-coordinator.js"
import type { NexumAgentAdapter, NexumAgentRegistry } from "./agent-registry.js"
import type { NexumAgentBindingStore } from "./agent-recovery.js"

export type NexumAgentExecutableAdapter = NexumAgentAdapter & {
  readonly start: (input: AgentExecutionInput) => Promise<AgentRuntimeSession>
  readonly resume?: (input: AgentExecutionInput & { readonly providerSessionID: string }) => Promise<AgentRuntimeSession>
  readonly recover?: (input: AgentExecutionInput & { readonly providerSessionID: string; readonly checkpointSummary: string }) => Promise<AgentRuntimeSession>
}

export type NexumAgentRunInput = AgentExecutionInput & {
  readonly sessionID: string
  readonly parentSessionID?: string
  readonly childSessionID?: string
  readonly name?: string
  readonly label?: string
  readonly mode?: "one_shot" | "continuable"
  readonly depth?: number
  readonly executionID?: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly operation?: "start" | "resume" | "recover"
  readonly recoveryAction?: AgentRecoveryAction
}

export type NexumAgentRunResult = {
  readonly settlement: NexumAgentSettlementResult
  readonly binding?: AgentRuntimeSession["binding"]
  readonly eventCount: number
}

export interface NexumAgentExecutorOptions {
  readonly registry: NexumAgentRegistry
  readonly coordinator: NexumAgentCoordinator
  readonly events: EventSink
  readonly bindings?: NexumAgentBindingStore
}

export interface NexumAgentExecutor {
  /** 执行一个已经由 Coordinator 创建并进入 running 的 Dispatch。 */
  readonly run: (input: NexumAgentRunInput) => Promise<NexumAgentRunResult>
  /** 并发执行多个已就绪 Dispatch；每个 Dispatch 仍独立结算和发布事件。 */
  readonly runConcurrent: (inputs: readonly NexumAgentRunInput[]) => Promise<readonly NexumAgentRunResult[]>
}

export function createNexumAgentExecutor(options: NexumAgentExecutorOptions): NexumAgentExecutor {
  const localSequences = new Map<string, number>()
  const run = async (input: NexumAgentRunInput): Promise<NexumAgentRunResult> => {
    const adapter = resolveExecutableAdapter(options.registry.resolve(input.agentID))
    let session: AgentRuntimeSession
    try {
      session = await startSession(adapter, input)
    } catch (error) {
      const classified = classifyNexumAgentError(error)
      await publishSyntheticFailure(input, options.events, localSequences, classified)
      return {
        settlement: await options.coordinator.settleDispatch({
          dispatchID: input.dispatchID,
          attempt: input.attempt ?? 1,
          status: classified.code === "cancelled" ? "cancelled" : "failed",
          failureCode: classified.code,
        }),
        eventCount: 0,
      }
    }
    await options.bindings?.save(session.binding)
    const buffer = createNexumAgentEventBuffer()
    const artifacts: AgentArtifact[] = []
    let eventCount = 0
    let settlement: NexumAgentDispatchSettlement | undefined

    try {
      for await (const event of session.events) {
        eventCount += 1
        if (event.type === "agent.artifact.created") artifacts.push(event.data.artifact)
        for (const emitted of buffer.push(event)) {
          await publishProjectedEvent(emitted, input, options.events, localSequences)
        }
        if (isTerminalEvent(event)) {
          settlement = toSettlement(event, input, artifacts)
          break
        }
      }
      for (const emitted of buffer.flush()) {
        await publishProjectedEvent(emitted, input, options.events, localSequences)
      }
      if (!settlement) {
        settlement = {
          dispatchID: input.dispatchID,
          attempt: input.attempt ?? 1,
          status: "failed",
          failureCode: "upstream_failed",
        }
        await publishSyntheticFailure(input, options.events, localSequences)
      }
    } catch (error) {
      const classified = classifyNexumAgentError(error)
      await publishSyntheticFailure(input, options.events, localSequences, classified)
      settlement = {
        dispatchID: input.dispatchID,
        attempt: input.attempt ?? 1,
        status: classified.code === "cancelled" ? "cancelled" : "failed",
        failureCode: classified.code,
      }
    } finally {
      await options.bindings?.save(session.binding)
      await session.close()
    }

    return {
      settlement: await options.coordinator.settleDispatch({ ...settlement, artifacts }),
      binding: session.binding,
      eventCount,
    }
  }
  return {
    run,
    runConcurrent: (inputs) => Promise.all(inputs.map(run)),
  }
}

async function startSession(adapter: NexumAgentExecutableAdapter, input: NexumAgentRunInput): Promise<AgentRuntimeSession> {
  if (input.operation === "recover" && input.providerSessionID && input.checkpointSummary && adapter.recover) {
    return adapter.recover({ ...input, providerSessionID: input.providerSessionID, checkpointSummary: input.checkpointSummary })
  }
  if (input.operation === "resume" && input.providerSessionID && adapter.resume) {
    return adapter.resume({ ...input, providerSessionID: input.providerSessionID })
  }
  if (input.operation === "recover" && input.providerSessionID && input.checkpointSummary && adapter.resume) {
    return adapter.resume({ ...input, providerSessionID: input.providerSessionID })
  }
  return adapter.start(input)
}

function resolveExecutableAdapter(adapter: NexumAgentAdapter): NexumAgentExecutableAdapter {
  if (!isRecord(adapter) || typeof adapter.start !== "function") {
    throw new Error(`Agent 适配器 ${adapter.descriptor.id} 未提供统一 start 执行端口`)
  }
  return adapter as unknown as NexumAgentExecutableAdapter
}

async function publishProjectedEvent(
  event: AgentEvent,
  input: NexumAgentRunInput,
  events: EventSink,
  localSequences: Map<string, number>,
): Promise<void> {
  const projected = projectNexumAgentEvent(event, {
    sessionID: input.sessionID,
    ...(input.parentSessionID ? { parentSessionID: input.parentSessionID } : {}),
    childSessionID: input.childSessionID ?? input.sessionID,
    ...(input.name ? { name: input.name } : {}),
    ...(input.label ? { label: input.label } : {}),
    ...(input.mode ? { mode: input.mode } : {}),
    ...(input.depth !== undefined ? { depth: input.depth } : {}),
    ...(input.executionID ? { executionID: input.executionID } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.traceId ? { traceId: input.traceId } : {}),
    ...(input.workflowId ? { workflowId: input.workflowId } : {}),
  })
  for (const eventInput of projected) {
    await publishRuntimeEvent(eventInput, events, localSequences)
  }
}

async function publishRuntimeEvent(
  event: RuntimeEventInput,
  events: EventSink,
  localSequences: Map<string, number>,
): Promise<void> {
  if (events.append) {
    await events.append(event)
    return
  }
  const sequence = events.nextSequence
    ? await events.nextSequence(event.sessionID)
    : (localSequences.set(event.sessionID, (localSequences.get(event.sessionID) ?? 0) + 1), localSequences.get(event.sessionID)!)
  await events.publish({ ...event, sequence })
}

function toSettlement(
  event: AgentEvent,
  input: NexumAgentRunInput,
  artifacts: readonly AgentArtifact[],
): NexumAgentDispatchSettlement {
  if (event.type === "agent.completed") {
    return {
      dispatchID: input.dispatchID,
      attempt: input.attempt ?? 1,
      status: "completed",
      ...(event.data.summary ? { summary: event.data.summary } : {}),
      ...(artifacts.length > 0 ? { artifacts } : {}),
    }
  }
  if (event.type === "agent.cancelled") {
    return { dispatchID: input.dispatchID, attempt: input.attempt ?? 1, status: "cancelled" }
  }
  if (event.type === "agent.failed") {
    return {
      dispatchID: input.dispatchID,
      attempt: input.attempt ?? 1,
      status: "failed",
      failureCode: event.data.error.code,
      ...(artifacts.length > 0 ? { artifacts } : {}),
    }
  }
  return { dispatchID: input.dispatchID, attempt: input.attempt ?? 1, status: "failed", failureCode: "upstream_failed" }
}

async function publishSyntheticFailure(
  input: NexumAgentRunInput,
  events: EventSink,
  localSequences: Map<string, number>,
  error: AgentAdapterError = {
    code: "upstream_failed",
    message: "Agent provider ended without a terminal event",
    retryable: false,
  },
): Promise<void> {
  const session = createNexumAgentSession({
    taskID: input.taskID,
    dispatchID: input.dispatchID,
    agentID: input.agentID,
    ...(input.providerSessionID ? { providerSessionID: input.providerSessionID } : {}),
  } satisfies AgentSessionIdentity)
  const event = session.accept({ type: "agent.failed", data: { result: "failed", error } })
  if (event) await publishProjectedEvent(event, input, events, localSequences)
}

function isTerminalEvent(event: AgentEvent): boolean {
  return event.type === "agent.completed" || event.type === "agent.failed" || event.type === "agent.cancelled"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
