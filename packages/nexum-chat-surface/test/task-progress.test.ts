import { expect, test } from "bun:test"
import type { ChatSubagentCatalogItem, NexumOrchestrationState } from "../src/index.ts"
import { mergeTaskProgressState, readTaskProgressEvent, subagentTaskProgress, summarizeTaskProgress, taskDependencyTitles } from "../src/task-progress.ts"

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

test("任务进度汇总覆盖全部六种状态并按任务列表计算完成百分比", () => {
  const base = progress("running", "2026-12-31T00:03:00.000Z").tasks ?? []
  const tasks = [
    { ...base[0], id: "done", status: "completed" as const },
    { ...base[0], id: "run", status: "running" as const },
    { ...base[0], id: "queue", status: "queued" as const },
    { ...base[0], id: "block", status: "blocked" as const },
    { ...base[0], id: "fail", status: "failed" as const },
    { ...base[0], id: "cancel", status: "cancelled" as const },
    { ...base[0], id: "done-2", status: "completed" as const },
    { ...base[0], id: "done-3", status: "completed" as const },
  ]
  expect(summarizeTaskProgress(tasks)).toEqual({
    total: 8,
    completed: 3,
    running: 1,
    queued: 1,
    blocked: 1,
    failed: 1,
    cancelled: 1,
    percent: 38,
  })
  expect(summarizeTaskProgress([]).percent).toBe(0)
})

test("任务依赖展示标题，未知依赖回退到 ID", () => {
  const base = progress("running", "2026-12-31T00:03:00.000Z").tasks![0]
  const tasks = [
    { ...base, id: "t-1", title: "梳理事件契约" },
    { ...base, id: "t-2", title: "实现进度面板" },
  ]
  expect(taskDependencyTitles(["t-1", "external-task"], tasks)).toEqual(["梳理事件契约", "external-task"])
})

test("直接子代理目录可以投影为任务看板快照", () => {
  const items: ChatSubagentCatalogItem[] = [
    {
      parentSessionID: "parent-1",
      childSessionID: "child-1",
      name: "audit-lifecycle",
      taskPreview: "检查生命周期",
      mode: "continuable",
      status: "running",
      depth: 1,
      createdAt: "2026-12-31T00:00:00.000Z",
      updatedAt: "2026-12-31T00:01:00.000Z",
    },
    {
      parentSessionID: "parent-1",
      childSessionID: "child-2",
      name: "audit-tests",
      mode: "one_shot",
      status: "completed",
      depth: 1,
      createdAt: "2026-12-31T00:00:00.000Z",
      updatedAt: "2026-12-31T00:02:00.000Z",
    },
  ]

  expect(subagentTaskProgress(items, { "child-1": "正在检查事件" })).toMatchObject({
    planID: "subagents:parent-1",
    state: "running",
    totalTasks: 2,
    runningTasks: 1,
    completedTasks: 1,
    tasks: [
      { id: "child-1", title: "audit-lifecycle", status: "running", activity: "正在检查事件" },
      { id: "child-2", title: "audit-tests", status: "completed" },
    ],
  })
  expect(subagentTaskProgress([])).toBeUndefined()
})
