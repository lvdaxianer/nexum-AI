/** 多 Workspace/Session Agent Runtime 的隔离合成 workload 与机器可读门禁。 */

import type { AgentEvent, AgentEventInput } from "@nexum/protocol"
import { createNexumAgentEventBuffer } from "./agent-event-buffer.js"
import { createNexumAgentInboxStore } from "./agent-inbox.js"
import { createNexumAgentSession } from "./agent-session.js"

export type NexumAgentFleetWorkloadOptions = {
  readonly workspaceCount?: number
  readonly sessionsPerWorkspace?: number
  readonly eventsPerSession?: number
}

export type NexumAgentFleetPerformanceMetrics = {
  readonly workloadVersion: "nexum.agent-fleet.synthetic.v1"
  readonly workspaceCount: number
  readonly activeSessions: number
  readonly eventsPublished: number
  readonly storeNotifications: number
  readonly noOpStoreNotifications: number
  readonly invalidEventPublishes: number
  readonly invalidWakeups: number
  readonly duplicateConsumptions: number
  readonly durationMs: number
  readonly residentMemoryBytesPerChat: number
  readonly collectedAt: string
}

export type NexumAgentFleetPerformanceThresholds = {
  readonly maxStoreNotifications: number
  readonly maxNoOpStoreNotifications: number
  readonly maxInvalidEventPublishes: number
  readonly maxInvalidWakeups: number
  readonly maxDuplicateConsumptions: number
  readonly maxDurationMs: number
  readonly maxResidentMemoryBytesPerChat: number
}

export type NexumAgentFleetPerformanceGateResult = {
  readonly status: "PASS" | "FAIL" | "INCOMPLETE"
  readonly exitCode: 0 | 1 | 2
  readonly metrics: Partial<NexumAgentFleetPerformanceMetrics>
  readonly thresholds: NexumAgentFleetPerformanceThresholds
  readonly failures: readonly { readonly metric: string; readonly actual: number; readonly threshold: number }[]
  readonly missing: readonly string[]
}

const DEFAULT_THRESHOLDS: NexumAgentFleetPerformanceThresholds = {
  maxStoreNotifications: 10_000,
  maxNoOpStoreNotifications: 0,
  maxInvalidEventPublishes: 0,
  maxInvalidWakeups: 0,
  maxDuplicateConsumptions: 0,
  maxDurationMs: 5_000,
  maxResidentMemoryBytesPerChat: 8 * 1024 * 1024,
}

export async function runNexumAgentFleetWorkload(options: NexumAgentFleetWorkloadOptions = {}): Promise<NexumAgentFleetPerformanceMetrics> {
  const workspaceCount = positiveInteger(options.workspaceCount, 4)
  const sessionsPerWorkspace = positiveInteger(options.sessionsPerWorkspace, 4)
  const eventsPerSession = positiveInteger(options.eventsPerSession, 3)
  const startedAt = performance.now()
  const heapBefore = process.memoryUsage().heapUsed
  const inbox = createNexumAgentInboxStore()
  let eventsPublished = 0
  let storeNotifications = 0
  let noOpStoreNotifications = 0
  let invalidEventPublishes = 0
  let invalidWakeups = 0
  let duplicateConsumptions = 0
  const consumed = new Set<string>()

  for (const workspaceIndex of Array.from({ length: workspaceCount }, (_, index) => index)) {
    for (const sessionIndex of Array.from({ length: sessionsPerWorkspace }, (_, index) => index)) {
      const sessionID = `fleet-w${workspaceIndex}-s${sessionIndex}`
      const session = createNexumAgentSession({ taskID: `task-${sessionID}`, dispatchID: `dispatch-${sessionID}`, agentID: "fake-agent" })
      const buffer = createNexumAgentEventBuffer({ maxDeltaLength: 4_096 })
      const fakeAdapter = createFakeAdapter(sessionID, eventsPerSession)
      fakeAdapter.run(session.accept, (event) => {
        const emitted = buffer.push(event)
        eventsPublished += emitted.length
      })
      eventsPublished += buffer.flush().length
      const message = await inbox.enqueue({
        id: `message-${sessionID}`,
        recipientTaskID: `task-${sessionID}`,
        type: "dependency-ready",
        payload: { workspaceID: `workspace-${workspaceIndex}`, sessionID },
        idempotencyKey: `dependency-ready:${sessionID}`,
      })
      storeNotifications += 1
      const claimed = await inbox.claim(`task-${sessionID}`)
      if (!claimed) {
        invalidWakeups += 1
      } else {
        if (consumed.has(claimed.id)) duplicateConsumptions += 1
        consumed.add(claimed.id)
        await inbox.ack(message.id)
      }
    }
  }

  const elapsed = Math.max(0, performance.now() - startedAt)
  const heapAfter = process.memoryUsage().heapUsed
  const activeSessions = workspaceCount * sessionsPerWorkspace
  return {
    workloadVersion: "nexum.agent-fleet.synthetic.v1",
    workspaceCount,
    activeSessions,
    eventsPublished,
    storeNotifications,
    invalidEventPublishes,
    invalidWakeups,
    duplicateConsumptions,
    noOpStoreNotifications,
    durationMs: elapsed,
    residentMemoryBytesPerChat: Math.max(0, heapAfter - heapBefore) / activeSessions,
    collectedAt: new Date().toISOString(),
  }
}

export function evaluateNexumAgentFleetGate(
  metrics: Partial<NexumAgentFleetPerformanceMetrics>,
  thresholds: NexumAgentFleetPerformanceThresholds = DEFAULT_THRESHOLDS,
): NexumAgentFleetPerformanceGateResult {
  const required = [
    "workspaceCount",
    "activeSessions",
    "eventsPublished",
    "storeNotifications",
    "noOpStoreNotifications",
    "invalidEventPublishes",
    "invalidWakeups",
    "duplicateConsumptions",
    "durationMs",
    "residentMemoryBytesPerChat",
  ] as const
  const missing = required.filter((key) => typeof metrics[key] !== "number" || !Number.isFinite(metrics[key]))
  if (missing.length > 0) return { status: "INCOMPLETE", exitCode: 2, metrics, thresholds, failures: [], missing }
  const checks = [
    ["storeNotifications", metrics.storeNotifications!, thresholds.maxStoreNotifications],
    ["noOpStoreNotifications", metrics.noOpStoreNotifications!, thresholds.maxNoOpStoreNotifications],
    ["invalidEventPublishes", metrics.invalidEventPublishes!, thresholds.maxInvalidEventPublishes],
    ["invalidWakeups", metrics.invalidWakeups!, thresholds.maxInvalidWakeups],
    ["duplicateConsumptions", metrics.duplicateConsumptions!, thresholds.maxDuplicateConsumptions],
    ["durationMs", metrics.durationMs!, thresholds.maxDurationMs],
    ["residentMemoryBytesPerChat", metrics.residentMemoryBytesPerChat!, thresholds.maxResidentMemoryBytesPerChat],
  ] as const
  const failures = checks.flatMap(([metric, actual, threshold]) => actual > threshold ? [{ metric, actual, threshold }] : [])
  return { status: failures.length === 0 ? "PASS" : "FAIL", exitCode: failures.length === 0 ? 0 : 1, metrics, thresholds, failures, missing: [] }
}

export async function runNexumAgentFleetGate(
  options: NexumAgentFleetWorkloadOptions = {},
  thresholds: NexumAgentFleetPerformanceThresholds = DEFAULT_THRESHOLDS,
): Promise<NexumAgentFleetPerformanceGateResult> {
  return evaluateNexumAgentFleetGate(await runNexumAgentFleetWorkload(options), thresholds)
}

export function formatNexumAgentFleetGateResult(result: NexumAgentFleetPerformanceGateResult): string {
  return JSON.stringify(result)
}

function createFakeAdapter(sessionID: string, eventsPerSession: number): {
  readonly run: (accept: (input: AgentEventInput) => AgentEvent | undefined, publish: (event: AgentEvent) => void) => void
} {
  return {
    run: (accept, publish) => {
      for (const eventIndex of Array.from({ length: Math.max(1, eventsPerSession - 1) }, (_, index) => index)) {
        const event = accept({
          type: "agent.message.delta",
          data: { messageID: `message-${sessionID}`, delta: `event-${eventIndex}`, format: "plain" },
        })
        if (event) publish(event)
      }
      const completed = accept({ type: "agent.completed", data: { result: "completed", summary: "synthetic" } })
      if (completed) publish(completed)
    },
  }
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && value !== undefined && value > 0 ? value : fallback
}
