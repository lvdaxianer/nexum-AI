/**
 * Nexum Core 的 Agent Task/Dispatch 状态机与依赖图。
 *
 * 该模块只操作 Protocol 的厂商无关记录；持久化由上层 Store/Server 组合注入。
 */

import type { AgentAdapterErrorCode, AgentDispatch, AgentDispatchStatus, AgentTask, AgentTaskStatus } from "@nexum/protocol"

const TASK_TRANSITIONS: Readonly<Record<AgentTaskStatus, readonly AgentTaskStatus[]>> = {
  pending: ["ready", "blocked", "cancelled"],
  ready: ["running", "waiting", "blocked", "cancelled"],
  running: ["waiting", "completed", "failed", "cancelled"],
  waiting: ["ready", "running", "completed", "failed", "blocked", "cancelled"],
  completed: [],
  failed: ["ready", "cancelled"],
  blocked: ["ready", "cancelled"],
  cancelled: [],
}

const DISPATCH_TRANSITIONS: Readonly<Record<AgentDispatchStatus, readonly AgentDispatchStatus[]>> = {
  pending: ["running", "waiting", "cancelled"],
  running: ["waiting", "completed", "failed", "cancelled"],
  waiting: ["running", "completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
}

export type NexumAgentTaskGraphErrorCode =
  | "duplicate_task"
  | "unknown_task"
  | "unknown_dependency"
  | "cycle_detected"
  | "invalid_transition"
  | "dependency_not_ready"
  | "duplicate_dispatch"
  | "unknown_dispatch"

export class NexumAgentTaskGraphError extends Error {
  constructor(
    readonly code: NexumAgentTaskGraphErrorCode,
    message: string,
    readonly id?: string,
  ) {
    super(message)
    this.name = "NexumAgentTaskGraphError"
  }
}

export interface NexumAgentTaskGraph {
  readonly addTask: (task: AgentTask) => AgentTask
  readonly addTasks: (tasks: readonly AgentTask[]) => readonly AgentTask[]
  readonly getTask: (taskID: string) => AgentTask | undefined
  readonly listTasks: () => readonly AgentTask[]
  readonly transitionTask: (taskID: string, status: AgentTaskStatus) => AgentTask
  readonly attachArtifacts: (taskID: string, artifactIDs: readonly string[]) => AgentTask
  readonly promoteReady: () => readonly AgentTask[]
  readonly addDispatch: (dispatch: AgentDispatch) => AgentDispatch
  readonly getDispatch: (dispatchID: string) => AgentDispatch | undefined
  readonly listDispatches: (taskID?: string) => readonly AgentDispatch[]
  readonly transitionDispatch: (dispatchID: string, status: AgentDispatchStatus, completedAt?: string, failureCode?: AgentAdapterErrorCode) => AgentDispatch
}

export function createNexumAgentTaskGraph(): NexumAgentTaskGraph {
  const tasks = new Map<string, AgentTask>()
  const dispatches = new Map<string, AgentDispatch>()

  return {
    addTask: (task) => addTasks(tasks, [task])[0]!,
    addTasks: (items) => addTasks(tasks, items),
    getTask: (taskID) => cloneTask(tasks.get(taskID)),
    listTasks: () => [...tasks.values()].map((task) => cloneTask(task)!),
    transitionTask: (taskID, status) => transitionTask(tasks, taskID, status),
    attachArtifacts: (taskID, artifactIDs) => attachArtifacts(tasks, taskID, artifactIDs),
    promoteReady: () => promoteReady(tasks),
    addDispatch: (dispatch) => addDispatch(tasks, dispatches, dispatch),
    getDispatch: (dispatchID) => cloneDispatch(dispatches.get(dispatchID)),
    listDispatches: (taskID) => [...dispatches.values()]
      .filter((dispatch) => taskID === undefined || dispatch.taskID === taskID)
      .map((dispatch) => cloneDispatch(dispatch)!),
    transitionDispatch: (dispatchID, status, completedAt, failureCode) => transitionDispatch(dispatches, dispatchID, status, completedAt, failureCode),
  }
}

function addTasks(store: Map<string, AgentTask>, items: readonly AgentTask[]): readonly AgentTask[] {
  const batch = new Map(store)
  items.forEach((task) => {
    if (!isSafeID(task.id)) throw new NexumAgentTaskGraphError("unknown_task", "Task 标识无效", task.id)
    if (batch.has(task.id)) throw new NexumAgentTaskGraphError("duplicate_task", "Task 已存在", task.id)
    const dependencies = uniqueIDs(task.dependencyTaskIDs)
    dependencies.forEach((dependencyID) => {
      if (!isSafeID(dependencyID)) throw new NexumAgentTaskGraphError("unknown_dependency", "依赖 Task 标识无效", dependencyID)
    })
    batch.set(task.id, { ...task, dependencyTaskIDs: dependencies, status: task.status ?? "pending" })
  })
  batch.forEach((task) => {
    task.dependencyTaskIDs?.forEach((dependencyID) => {
      if (!batch.has(dependencyID)) throw new NexumAgentTaskGraphError("unknown_dependency", "依赖 Task 不存在", dependencyID)
    })
  })
  if (hasCycle(batch)) throw new NexumAgentTaskGraphError("cycle_detected", "Task 依赖图不能包含循环")
  items.forEach((task) => store.set(task.id, batch.get(task.id)!))
  return items.map((task) => cloneTask(store.get(task.id))!)
}

function transitionTask(store: Map<string, AgentTask>, taskID: string, status: AgentTaskStatus): AgentTask {
  const task = requireTask(store, taskID)
  const current = task.status ?? "pending"
  if (!TASK_TRANSITIONS[current].includes(status)) {
    throw new NexumAgentTaskGraphError("invalid_transition", `Task 不能从 ${current} 转为 ${status}`, taskID)
  }
  if (status === "running" && !dependenciesCompleted(store, task)) {
    throw new NexumAgentTaskGraphError("dependency_not_ready", "Task 依赖尚未全部完成", taskID)
  }
  const updated = { ...task, status }
  store.set(taskID, updated)
  return updated
}

function attachArtifacts(store: Map<string, AgentTask>, taskID: string, artifactIDs: readonly string[]): AgentTask {
  const task = requireTask(store, taskID)
  const updated = { ...task, artifactIDs: uniqueIDs([...(task.artifactIDs ?? []), ...artifactIDs]) }
  store.set(taskID, updated)
  return updated
}

function promoteReady(store: Map<string, AgentTask>): readonly AgentTask[] {
  const promoted: AgentTask[] = []
  store.forEach((task) => {
    const status = task.status ?? "pending"
    if (status !== "pending" && status !== "waiting") return
    const dependencies = task.dependencyTaskIDs ?? []
    if (dependencies.some((dependencyID) => isBlocking(store.get(dependencyID)?.status))) {
      const blocked = { ...task, status: "blocked" as const }
      store.set(task.id, blocked)
      promoted.push(blocked)
      return
    }
    if (!dependenciesCompleted(store, task)) return
    const ready = { ...task, status: "ready" as const }
    store.set(task.id, ready)
    promoted.push(ready)
  })
  return promoted
}

function addDispatch(tasks: Map<string, AgentTask>, dispatches: Map<string, AgentDispatch>, dispatch: AgentDispatch): AgentDispatch {
  if (dispatches.has(dispatch.id)) throw new NexumAgentTaskGraphError("duplicate_dispatch", "Dispatch 已存在", dispatch.id)
  const task = requireTask(tasks, dispatch.taskID)
  if (!["ready", "running", "waiting"].includes(task.status ?? "pending")) {
    throw new NexumAgentTaskGraphError("dependency_not_ready", "Task 当前不可创建 Dispatch", dispatch.taskID)
  }
  dispatches.set(dispatch.id, dispatch)
  return dispatch
}

function transitionDispatch(
  store: Map<string, AgentDispatch>,
  dispatchID: string,
  status: AgentDispatchStatus,
  completedAt?: string,
  failureCode?: AgentAdapterErrorCode,
): AgentDispatch {
  const dispatch = store.get(dispatchID)
  if (!dispatch) throw new NexumAgentTaskGraphError("unknown_dispatch", "Dispatch 不存在", dispatchID)
  if (!DISPATCH_TRANSITIONS[dispatch.status].includes(status)) {
    throw new NexumAgentTaskGraphError("invalid_transition", `Dispatch 不能从 ${dispatch.status} 转为 ${status}`, dispatchID)
  }
  const updated = {
    ...dispatch,
    status,
    ...(completedAt === undefined ? {} : { completedAt }),
    ...(failureCode === undefined ? {} : { failureCode }),
  }
  store.set(dispatchID, updated)
  return updated
}

function requireTask(store: Map<string, AgentTask>, taskID: string): AgentTask {
  const task = store.get(taskID)
  if (!task) throw new NexumAgentTaskGraphError("unknown_task", "Task 不存在", taskID)
  return task
}

function dependenciesCompleted(store: Map<string, AgentTask>, task: AgentTask): boolean {
  return (task.dependencyTaskIDs ?? []).every((dependencyID) => store.get(dependencyID)?.status === "completed")
}

function isBlocking(status: AgentTaskStatus | undefined): boolean {
  return status === "failed" || status === "blocked" || status === "cancelled"
}

function uniqueIDs(ids: readonly string[] | undefined): readonly string[] {
  return [...new Set(ids ?? [])]
}

function hasCycle(tasks: Map<string, AgentTask>): boolean {
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (taskID: string): boolean => {
    if (visiting.has(taskID)) return true
    if (visited.has(taskID)) return false
    visiting.add(taskID)
    const task = tasks.get(taskID)
    if (task?.dependencyTaskIDs?.some(visit)) return true
    visiting.delete(taskID)
    visited.add(taskID)
    return false
  }
  return [...tasks.keys()].some(visit)
}

function cloneTask(task: AgentTask | undefined): AgentTask | undefined {
  if (!task) return undefined
  return {
    ...task,
    ...(task.dependencyTaskIDs ? { dependencyTaskIDs: [...task.dependencyTaskIDs] } : {}),
    ...(task.artifactIDs ? { artifactIDs: [...task.artifactIDs] } : {}),
  }
}

function cloneDispatch(dispatch: AgentDispatch | undefined): AgentDispatch | undefined {
  return dispatch ? { ...dispatch } : undefined
}

function isSafeID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}
