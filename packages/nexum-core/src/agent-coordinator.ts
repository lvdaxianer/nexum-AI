/**
 * Nexum Core 的 Task Coordinator。
 *
 * Coordinator 负责把 Dispatch 终态、Artifact、依赖推进和 Inbox 通知放在一次
 * 领域结算中；真实持久化可通过同名端口替换内存参考实现。
 */

import type { AgentAdapterErrorCode, AgentArtifact, AgentDispatch, AgentDispatchStatus, AgentTask, AgentTaskSettlementSummary, AgentTaskStatus } from "@nexum/protocol"
import { createNexumAgentInboxStore } from "./agent-inbox.js"
import type { NexumAgentInboxStore } from "./agent-inbox.js"
import { createNexumAgentTaskGraph } from "./agent-task-graph.js"
import type { NexumAgentTaskGraph } from "./agent-task-graph.js"

export type NexumAgentCoordinatorErrorCode =
  | "invalid_dispatch"
  | "unknown_dispatch"
  | "stale_report"
  | "no_agent_candidate"
  | "invalid_retry"

export class NexumAgentCoordinatorError extends Error {
  constructor(
    readonly code: NexumAgentCoordinatorErrorCode,
    message: string,
    readonly dispatchID?: string,
  ) {
    super(message)
    this.name = "NexumAgentCoordinatorError"
  }
}

export type NexumAgentDispatchSettlement = {
  readonly dispatchID: string
  readonly attempt: number
  readonly status: Extract<AgentDispatchStatus, "completed" | "failed" | "cancelled">
  readonly summary?: string
  readonly artifacts?: readonly AgentArtifact[]
  readonly failureCode?: AgentAdapterErrorCode
}

export type NexumAgentSettlementResult = {
  readonly accepted: boolean
  readonly dispatch: AgentDispatch
  readonly task: AgentTask
  readonly artifacts: readonly AgentArtifact[]
  readonly promotedTasks: readonly AgentTask[]
  readonly parentSummary: AgentTaskSettlementSummary
}

export interface NexumAgentCoordinatorOptions {
  readonly graph?: NexumAgentTaskGraph
  readonly inbox?: NexumAgentInboxStore
  readonly now?: () => number
}

export interface NexumAgentCoordinator {
  readonly graph: NexumAgentTaskGraph
  readonly inbox: NexumAgentInboxStore
  readonly addTask: (task: AgentTask) => AgentTask
  readonly getTask: (taskID: string) => AgentTask | undefined
  readonly getDispatch: (dispatchID: string) => AgentDispatch | undefined
  readonly getArtifact: (artifactID: string) => AgentArtifact | undefined
  readonly dispatch: (taskID: string, agentIDs: readonly string[], options?: { readonly retry?: boolean }) => Promise<readonly AgentDispatch[]>
  readonly settleDispatch: (input: NexumAgentDispatchSettlement) => Promise<NexumAgentSettlementResult>
}

export function createNexumAgentCoordinator(options: NexumAgentCoordinatorOptions = {}): NexumAgentCoordinator {
  const graph = options.graph ?? createNexumAgentTaskGraph()
  const inbox = options.inbox ?? createNexumAgentInboxStore(options.now ? { now: options.now } : {})
  const now = options.now ?? Date.now
  const artifacts = new Map<string, AgentArtifact>()
  let dispatchSequence = 0

  const coordinator: NexumAgentCoordinator = {
    graph,
    inbox,
    addTask: (task) => {
      const added = graph.addTask(task)
      graph.promoteReady()
      return graph.getTask(added.id)!
    },
    getTask: (taskID) => graph.getTask(taskID),
    getDispatch: (dispatchID) => graph.getDispatch(dispatchID),
    getArtifact: (artifactID) => artifacts.get(artifactID),
    dispatch: async (taskID, agentIDs, dispatchOptions) => {
      if (agentIDs.length === 0) throw new NexumAgentCoordinatorError("no_agent_candidate", "至少需要一个 Agent 候选")
      const task = graph.getTask(taskID)
      if (!task) throw new NexumAgentCoordinatorError("invalid_dispatch", "Task 不存在")
      if (dispatchOptions?.retry) {
        if (task.status !== "failed") throw new NexumAgentCoordinatorError("invalid_retry", "只有 failed Task 可以 retry")
        graph.transitionTask(taskID, "ready")
      }
      const current = graph.getTask(taskID)
      if (!current || !["ready", "running", "waiting"].includes(current.status ?? "pending")) {
        throw new NexumAgentCoordinatorError("invalid_dispatch", "Task 当前不可创建 Dispatch")
      }
      if (current.status === "ready") graph.transitionTask(taskID, "running")
      const selected = current.strategy === "single" || current.strategy === undefined ? [agentIDs[0]!] : [...new Set(agentIDs)]
      return selected.map((agentID) => {
        const dispatch: AgentDispatch = {
          id: `dispatch-${++dispatchSequence}`,
          taskID,
          agentID,
          strategy: current.strategy ?? "single",
          attempt: (graph.listDispatches(taskID).reduce((max, item) => Math.max(max, item.attempt), 0) || 0) + 1,
          status: "pending",
          createdAt: new Date(now()).toISOString(),
        }
        graph.addDispatch(dispatch)
        return graph.transitionDispatch(dispatch.id, "running", new Date(now()).toISOString())
      })
    },
    settleDispatch: async (input) => settleDispatch(input, graph, inbox, artifacts, now),
  }
  return coordinator
}

async function settleDispatch(
  input: NexumAgentDispatchSettlement,
  graph: NexumAgentTaskGraph,
  inbox: NexumAgentInboxStore,
  artifacts: Map<string, AgentArtifact>,
  now: () => number,
): Promise<NexumAgentSettlementResult> {
  const current = graph.getDispatch(input.dispatchID)
  if (!current) throw new NexumAgentCoordinatorError("unknown_dispatch", "Dispatch 不存在", input.dispatchID)
  const task = graph.getTask(current.taskID)
  if (!task) throw new NexumAgentCoordinatorError("invalid_dispatch", "Dispatch 所属 Task 不存在", input.dispatchID)
  if (current.status === "completed" || current.status === "failed" || current.status === "cancelled") {
    return {
      accepted: false,
      dispatch: current,
      task,
      artifacts: [],
      promotedTasks: [],
      parentSummary: createParentSummary(task, current, task.artifactIDs ?? []),
    }
  }
  if (current.attempt !== input.attempt) throw new NexumAgentCoordinatorError("stale_report", "Dispatch attempt 已过期", input.dispatchID)

  const settledAt = new Date(now()).toISOString()
  const dispatch = graph.transitionDispatch(input.dispatchID, input.status, settledAt, input.failureCode)
  const savedArtifacts = input.artifacts?.map((artifact) => ({ ...artifact })) ?? []
  savedArtifacts.forEach((artifact) => artifacts.set(artifact.id, artifact))
  if (savedArtifacts.length > 0) graph.attachArtifacts(task.id, savedArtifacts.map((artifact) => artifact.id))

  const taskStatus = settleTaskStatus(graph, task, dispatch)
  if (taskStatus !== (graph.getTask(task.id)?.status ?? "pending")) {
    graph.transitionTask(task.id, taskStatus)
  }
  const updatedTask = graph.getTask(task.id)!
  const promoted = graph.promoteReady()
  const readyTasks = promoted.filter((item) => item.status === "ready")
  await Promise.all(readyTasks.map((readyTask) => inbox.enqueue({
    id: `message:${readyTask.id}:dependency-ready:${task.id}:${dispatch.id}`,
    recipientTaskID: readyTask.id,
    senderTaskID: task.id,
    senderDispatchID: dispatch.id,
    type: "dependency-ready",
    payload: {
      taskID: task.id,
      dispatchID: dispatch.id,
      status: updatedTask.status ?? "pending",
      ...(input.summary ? { summary: input.summary } : {}),
      ...(savedArtifacts.length > 0 ? { artifactIDs: savedArtifacts.map((artifact) => artifact.id) } : {}),
    },
    idempotencyKey: `dependency-ready:${task.id}:${dispatch.id}`,
    createdAt: settledAt,
  })))
  return {
    accepted: true,
    dispatch: graph.getDispatch(dispatch.id)!,
    task: updatedTask,
    artifacts: savedArtifacts,
    promotedTasks: readyTasks,
    parentSummary: createParentSummary(updatedTask, dispatch, savedArtifacts.map((artifact) => artifact.id)),
  }
}

function createParentSummary(task: AgentTask, dispatch: AgentDispatch, artifactIDs: readonly string[]): AgentTaskSettlementSummary {
  return {
    taskID: task.id,
    dispatchID: dispatch.id,
    status: task.status ?? "pending",
    artifactIDs: [...new Set(artifactIDs)],
    ...(dispatch.failureCode ? { failureCode: dispatch.failureCode } : {}),
  }
}

function settleTaskStatus(graph: NexumAgentTaskGraph, task: AgentTask, settled: AgentDispatch): Extract<AgentTaskStatus, "completed" | "failed" | "cancelled" | "waiting"> {
  const dispatches = graph.listDispatches(task.id)
  const strategy = task.strategy ?? "single"
  if (strategy === "single") return settled.status === "completed" ? "completed" : settled.status === "cancelled" ? "cancelled" : "failed"
  if (strategy === "race") {
    if (settled.status === "completed") {
      dispatches.filter((dispatch) => dispatch.id !== settled.id && ["pending", "running", "waiting"].includes(dispatch.status)).forEach((dispatch) => {
        graph.transitionDispatch(dispatch.id, "cancelled", new Date().toISOString())
      })
      return "completed"
    }
    if (dispatches.some((dispatch) => ["pending", "running", "waiting"].includes(dispatch.status))) return "waiting"
    return dispatches.some((dispatch) => dispatch.status === "completed") ? "completed" : "failed"
  }
  if (dispatches.some((dispatch) => ["pending", "running", "waiting"].includes(dispatch.status))) return "waiting"
  if (dispatches.every((dispatch) => dispatch.status === "completed")) return "completed"
  if (dispatches.some((dispatch) => dispatch.status === "failed")) return "failed"
  return "cancelled"
}
