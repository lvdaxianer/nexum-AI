import type { ChatTaskDisplayStatus } from "./runtime-phase"

export type TaskTimingStatus = "running" | "waiting" | "final"
export type TaskTimingSummary = {
  readonly executionID: string
  readonly status: TaskTimingStatus
  readonly taskStartedAt?: string
  readonly taskCompletedAt?: string
  readonly taskElapsedMs?: number
}
export type ChatTaskTiming = TaskTimingSummary & { readonly displayStatus: ChatTaskDisplayStatus }

export function formatTaskElapsed(value: number): string {
  const seconds = Math.max(0, Math.floor(value / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, "0")).join(":")
}

export function taskTimingFromSummary(summary: TaskTimingSummary | undefined, displayStatus: boolean | ChatTaskDisplayStatus = false): ChatTaskTiming | undefined {
  if (!summary?.executionID || !summary.taskStartedAt) return undefined
  return { ...summary, displayStatus: typeof displayStatus === "string" ? displayStatus : displayStatus ? "recovery" : summary.status }
}

export function taskTimingAfterCancel(current: ChatTaskTiming | undefined, occurredAt?: string): ChatTaskTiming | undefined {
  if (!current || current.displayStatus === "final") return current
  return taskTimingAsFinal(current, occurredAt)
}

export function isTaskTerminalEvent(type: string, data: Record<string, unknown> = {}): boolean {
  if (type === "run.settled") return runResultFromEvent(data) !== undefined
  return type === "run.completed" || type === "run.failed" || type === "run.cancelled" || type === "run.timeout" || type === "session.completed" || type === "session.failed" || type === "session.cancelled"
}

export function mergeChatTaskTiming(current: ChatTaskTiming | undefined, incoming: ChatTaskTiming | undefined, currentSequence: number, nextSequence: number): ChatTaskTiming | undefined {
  if (!incoming || nextSequence < currentSequence) return current
  if (!current || current.executionID !== incoming.executionID) return incoming
  if (current.displayStatus === "final") return current
  return incoming
}

export function createTaskTimerController<T = ReturnType<typeof setInterval>>(
  onTick: () => void,
  schedule: (callback: () => void) => T = ((callback) => globalThis.setInterval(callback, 1000) as unknown as T),
  cancel: (handle: T) => void = ((handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>)),
) {
  let handle: T | undefined
  return {
    start() {
      if (handle !== undefined) return
      handle = schedule(onTick)
    },
    stop() {
      if (handle === undefined) return
      cancel(handle)
      handle = undefined
    },
  }
}

export function taskTimingAsFinal(current: ChatTaskTiming, occurredAt?: string): ChatTaskTiming {
  return taskTimingAsFinalWithStatus(current, "final", occurredAt)
}

export function taskTimingAsFinalWithStatus(current: ChatTaskTiming, displayStatus: Extract<ChatTaskDisplayStatus, "final" | "needs_attention" | "verified">, occurredAt?: string): ChatTaskTiming {
  const taskCompletedAt = occurredAt ?? new Date().toISOString()
  const startedAt = Date.parse(current.taskStartedAt ?? "")
  const completedAt = Date.parse(taskCompletedAt)
  const taskElapsedMs = current.taskElapsedMs ?? (Number.isFinite(startedAt) && Number.isFinite(completedAt) ? Math.max(0, completedAt - startedAt) : undefined)
  return { ...current, status: "final", displayStatus, taskCompletedAt, ...(taskElapsedMs !== undefined ? { taskElapsedMs } : {}) }
}

function runResultFromEvent(data: Record<string, unknown>): "completed" | "failed" | "cancelled" | undefined {
  return data.result === "completed" || data.result === "failed" || data.result === "cancelled" ? data.result : undefined
}
