import type { NexumOrchestrationExecution } from "@nexum/core"
import type { NexumOrchestrationState, NexumOrchestrationTaskState, NexumOrchestrationTaskStatus } from "@nexum/protocol"

/**
 * 将内部编排执行快照转换为面向 Surface 的任务进度投影。
 *
 * @param execution - 持久化的编排执行快照
 * @param activity - 当前父 Session 的安全活动摘要
 * @returns 可供 Protocol 和 ChatSurface 使用的任务进度
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export function toNexumTaskProgress(execution: NexumOrchestrationExecution, activity?: string): NexumOrchestrationState {
  const rawTasks = execution.plan.tasks.map((task) => {
    const delegations = execution.plan.delegations
      .filter((delegation) => delegation.taskIDs.includes(task.id))
      .flatMap((delegation) => execution.delegations.filter((status) => status.id === delegation.id))
    return { task, delegations, status: taskStatusFromDelegations(delegations) }
  })
  const statuses = new Map(rawTasks.map((item) => [item.task.id, item.status]))
  const runningTaskID = execution.delegations.find((delegation) => delegation.state === "running")?.dispatch?.taskID
  const tasks = rawTasks.map((item) => {
    const blocked = item.status === "queued" && item.task.dependsOn.some((dependency) => {
      const status = statuses.get(dependency)
      return status === "failed" || status === "blocked" || status === "cancelled"
    })
    const status = blocked ? "blocked" : item.status
    const failureCode = item.delegations.find((delegation) => delegation.state === "failed")?.failureCode
    return {
      id: item.task.id,
      title: item.task.title,
      status,
      dependsOn: [...item.task.dependsOn],
      updatedAt: execution.updatedAt,
      ...(runningTaskID === item.task.id && activity ? { activity } : {}),
      ...(failureCode ? { failureCode } : {}),
    } satisfies NexumOrchestrationTaskState
  })
  const completedTasks = tasks.filter((task) => task.status === "completed").length
  const runningTasks = tasks.filter((task) => task.status === "running").length
  const queuedTasks = tasks.filter((task) => task.status === "queued").length
  const blockedTasks = tasks.filter((task) => task.status === "blocked").length
  const failedTasks = tasks.filter((task) => task.status === "failed" || task.status === "cancelled").length
  return {
    planID: execution.planID,
    state: execution.state,
    totalTasks: tasks.length,
    verifiedTasks: completedTasks,
    completedTasks,
    runningTasks,
    queuedTasks,
    blockedTasks,
    failedTasks,
    activeChildren: execution.delegations.filter((delegation) => delegation.state === "running").length,
    queuedChildren: execution.delegations.filter((delegation) => delegation.state === "queued").length,
    failedChildren: execution.delegations.filter((delegation) => delegation.state === "failed").length,
    updatedAt: execution.updatedAt,
    tasks,
  }
}

function taskStatusFromDelegations(delegations: readonly NexumOrchestrationExecution["delegations"][number][]): NexumOrchestrationTaskStatus {
  if (delegations.some((delegation) => delegation.state === "failed")) return "failed"
  if (delegations.some((delegation) => delegation.state === "cancelled")) return "cancelled"
  if (delegations.some((delegation) => delegation.state === "running")) return "running"
  if (delegations.length > 0 && delegations.every((delegation) => delegation.state === "completed")) return "completed"
  return "queued"
}
