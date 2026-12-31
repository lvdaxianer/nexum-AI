import type { ChatSubagentCatalogItem, NexumOrchestrationState, NexumOrchestrationTaskState, NexumOrchestrationTaskStatus } from "./index"

const terminalTaskStatuses = new Set<NexumOrchestrationTaskStatus>(["completed", "blocked", "failed", "cancelled"])
const terminalPlanStates = new Set<NexumOrchestrationState["state"]>(["blocked", "completed", "failed", "cancelled"])

/**
 * 合并一个编排计划的进度快照，同时保护已经落盘的任务终态。
 *
 * @param current - 当前页面已知的计划快照
 * @param incoming - 新收到的计划快照
 * @returns 合并后的计划快照列表
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export function mergeTaskProgressState(current: readonly NexumOrchestrationState[], incoming: NexumOrchestrationState): readonly NexumOrchestrationState[] {
  const existing = current.find((item) => item.planID === incoming.planID)
  if (!existing) return [...current, incoming]
  if (Date.parse(incoming.updatedAt) < Date.parse(existing.updatedAt)) return current
  const existingTasks = new Map((existing.tasks ?? []).map((task) => [task.id, task]))
  const tasks = (incoming.tasks ?? []).map((task) => preserveTaskTerminal(existingTasks.get(task.id), task))
  const completedTasks = tasks.filter((task) => task.status === "completed").length
  const runningTasks = tasks.filter((task) => task.status === "running").length
  const queuedTasks = tasks.filter((task) => task.status === "queued").length
  const blockedTasks = tasks.filter((task) => task.status === "blocked").length
  const failedTasks = tasks.filter((task) => task.status === "failed" || task.status === "cancelled").length
  const allTasksTerminal = tasks.length > 0 && tasks.every((task) => terminalTaskStatuses.has(task.status))
  const preserveExistingPlan = allTasksTerminal && terminalPlanStates.has(existing.state)
  const next = {
    ...incoming,
    state: preserveExistingPlan ? existing.state : incoming.state,
    totalTasks: tasks.length,
    verifiedTasks: completedTasks,
    completedTasks,
    runningTasks,
    queuedTasks,
    blockedTasks,
    failedTasks,
    activeChildren: runningTasks,
    queuedChildren: queuedTasks,
    failedChildren: failedTasks,
    updatedAt: preserveExistingPlan ? existing.updatedAt : incoming.updatedAt,
    tasks,
  }
  return current.map((item) => item.planID === incoming.planID ? next : item)
}

function preserveTaskTerminal(existing: NexumOrchestrationTaskState | undefined, incoming: NexumOrchestrationTaskState): NexumOrchestrationTaskState {
  if (!existing || !terminalTaskStatuses.has(existing.status) || terminalTaskStatuses.has(incoming.status)) return incoming
  return existing
}

/**
 * 在事件流边界读取任务进度，畸形事件只被忽略，不影响聊天主链路。
 *
 * @param value - 未信任的事件 data
 * @returns 可渲染的编排进度快照
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export function readTaskProgressEvent(value: unknown): NexumOrchestrationState | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const progress = (value as Record<string, unknown>).progress
  if (!progress || typeof progress !== "object" || Array.isArray(progress)) return undefined
  const candidate = progress as Record<string, unknown>
  if (typeof candidate.planID !== "string" || typeof candidate.updatedAt !== "string" || !Array.isArray(candidate.tasks)) return undefined
  if (!candidate.tasks.every(isTaskProgressItem)) return undefined
  return progress as NexumOrchestrationState
}

function isTaskProgressItem(value: unknown): value is NexumOrchestrationTaskState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const task = value as Record<string, unknown>
  return typeof task.id === "string"
    && typeof task.title === "string"
    && typeof task.updatedAt === "string"
    && Array.isArray(task.dependsOn)
    && task.dependsOn.every((dependency) => typeof dependency === "string")
    && typeof task.status === "string"
    && ["queued", "running", "completed", "blocked", "failed", "cancelled"].includes(task.status)
}

export function summarizeTaskProgress(tasks: readonly NexumOrchestrationTaskState[]) {
  const completed = tasks.filter((task) => task.status === "completed").length
  return {
    total: tasks.length,
    completed,
    running: tasks.filter((task) => task.status === "running").length,
    queued: tasks.filter((task) => task.status === "queued").length,
    blocked: tasks.filter((task) => task.status === "blocked").length,
    failed: tasks.filter((task) => task.status === "failed").length,
    cancelled: tasks.filter((task) => task.status === "cancelled").length,
    percent: tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0,
  }
}

export function taskDependencyTitles(dependsOn: readonly string[], tasks: readonly NexumOrchestrationTaskState[]): string[] {
  const titles = new Map(tasks.map((task) => [task.id, task.title]))
  return dependsOn.map((id) => titles.get(id) ?? id)
}

/**
 * 将直接子代理链路投影为只读任务看板快照。
 *
 * 直接调用 Subagent 时服务端不会产生 orchestration plan，但前端已经拥有
 * 子代理目录和活动状态；这里复用同一套任务看板模型，避免用户需要理解两条执行链路。
 */
export function subagentTaskProgress(items: readonly ChatSubagentCatalogItem[], activity: Readonly<Record<string, string>> = {}): NexumOrchestrationState | undefined {
  const first = items[0]
  if (!first) return undefined
  const tasks = items.map((item) => ({
    id: item.childSessionID,
    title: item.label || item.name,
    status: subagentTaskStatus(item.status),
    dependsOn: [],
    updatedAt: item.updatedAt,
    activity: activity[item.childSessionID] || item.taskPreview,
    failureCode: item.failureCode,
  }))
  const completedTasks = tasks.filter((task) => task.status === "completed").length
  const runningTasks = tasks.filter((task) => task.status === "running").length
  const queuedTasks = tasks.filter((task) => task.status === "queued").length
  const failedTasks = tasks.filter((task) => task.status === "failed" || task.status === "cancelled").length
  const latestUpdatedAt = tasks.reduce((latest, task) => task.updatedAt > latest ? task.updatedAt : latest, first.updatedAt)
  const state = runningTasks > 0 || queuedTasks > 0
    ? "running"
    : failedTasks > 0
      ? "failed"
      : completedTasks === tasks.length
        ? "completed"
        : "cancelled"
  return {
    planID: `subagents:${first.parentSessionID}`,
    state,
    totalTasks: tasks.length,
    verifiedTasks: completedTasks,
    completedTasks,
    runningTasks,
    queuedTasks,
    blockedTasks: 0,
    failedTasks,
    activeChildren: runningTasks,
    queuedChildren: queuedTasks,
    failedChildren: failedTasks,
    updatedAt: latestUpdatedAt,
    tasks,
  }
}

function subagentTaskStatus(status: ChatSubagentCatalogItem["status"]): NexumOrchestrationTaskStatus {
  if (status === "starting" || status === "running") return "running"
  if (status === "completed") return "completed"
  if (status === "failed") return "failed"
  if (status === "cancelled" || status === "inactive") return "cancelled"
  return "queued"
}
