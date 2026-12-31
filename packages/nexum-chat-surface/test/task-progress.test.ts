import { expect, test } from "bun:test"
import type { NexumOrchestrationState } from "@nexum/protocol"
import { mergeTaskProgressState, readTaskProgressEvent } from "../src/task-progress.ts"

const progress = (status: "running" | "completed", updatedAt: string): NexumOrchestrationState => ({
  planID: "plan-1",
  state: status === "completed" ? "completed" : "running",
  totalTasks: 1,
  verifiedTasks: status === "completed" ? 1 : 0,
  completedTasks: status === "completed" ? 1 : 0,
  runningTasks: status === "running" ? 1 : 0,
  queuedTasks: 0,
  blockedTasks: 0,
  failedTasks: 0,
  activeChildren: status === "running" ? 1 : 0,
  queuedChildren: 0,
  failedChildren: 0,
  updatedAt,
  tasks: [{
    id: "task-1",
    title: "实现功能",
    status,
    dependsOn: [],
    updatedAt,
  }],
})

test("任务进度快照按 planID 增量合并并拒绝终态回退", () => {
  const completed = progress("completed", "2026-12-31T00:02:00.000Z")
  const running = progress("running", "2026-12-31T00:03:00.000Z")

  expect(mergeTaskProgressState([], completed)).toEqual([completed])
  expect(mergeTaskProgressState([completed], running)).toEqual([completed])
  expect(mergeTaskProgressState([completed], progress("completed", "2026-12-31T00:01:00.000Z"))).toEqual([completed])
  expect(mergeTaskProgressState([running], progress("completed", "2026-12-31T00:04:00.000Z"))).toMatchObject([{ state: "completed", tasks: [{ status: "completed" }] }])
})

test("任务进度事件只接受带任务列表的公共快照", () => {
  const snapshot = progress("running", "2026-12-31T00:03:00.000Z")
  expect(readTaskProgressEvent({ progress: snapshot })).toEqual(snapshot)
  expect(readTaskProgressEvent({ progress: { ...snapshot, tasks: [{ id: "bad" }] } })).toBeUndefined()
  expect(readTaskProgressEvent({ progress: "running" })).toBeUndefined()
})
