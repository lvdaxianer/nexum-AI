import { expect, test } from "bun:test"
import { createNexumAgentInboxStore } from "../src/agent-inbox.ts"
import { createNexumAgentReviewFeedbackStore, NexumAgentReviewFeedbackError } from "../src/agent-review-feedback.ts"

test("Review Feedback 必须绑定 Task 或 Session，并保存 diff 定位", async () => {
  const store = createNexumAgentReviewFeedbackStore({
    taskExists: (taskID) => taskID === "task-review",
  })
  const created = await store.create({
    feedbackID: "feedback-1",
    targetTaskID: "task-review",
    filePath: "packages/app/src/index.ts",
    baseRevision: "base-1",
    headRevision: "head-1",
    startLine: 10,
    endLine: 12,
    side: "head",
    body: "这里需要处理空值。",
  })

  expect(created.feedback).toMatchObject({
    feedbackID: "feedback-1",
    targetTaskID: "task-review",
    filePath: "packages/app/src/index.ts",
    startLine: 10,
    endLine: 12,
    side: "head",
    status: "active",
  })
  expect(created.delivery).toMatchObject({
    feedbackID: "feedback-1",
    targetTaskID: "task-review",
    status: "pending",
    idempotencyKey: "review-feedback:feedback-1",
  })
})

test("相同 feedback ID 幂等；缺少定位或目标时稳定拒绝", async () => {
  const store = createNexumAgentReviewFeedbackStore({ taskExists: () => true })
  const input = {
    feedbackID: "feedback-2",
    targetTaskID: "task-review",
    filePath: "src/a.ts",
    baseRevision: "base-1",
    headRevision: "head-1",
    startLine: 1,
    endLine: 1,
    side: "base" as const,
    body: "请修复。",
  }
  const first = await store.create(input)
  const duplicate = await store.create(input)
  expect(duplicate.duplicate).toBe(true)
  expect(duplicate.feedback.feedbackID).toBe(first.feedback.feedbackID)
  expect(store.snapshot()).toHaveLength(1)

  await expect(store.create({ ...input, feedbackID: "feedback-missing", targetTaskID: undefined })).rejects.toThrow(NexumAgentReviewFeedbackError)
  await expect(store.create({ ...input, feedbackID: "feedback-lines", startLine: 0 })).rejects.toThrow(NexumAgentReviewFeedbackError)
})

test("配置 Inbox 后自动投递结构化反馈，重复投递只产生一条消息和可关联事件", async () => {
  const inbox = createNexumAgentInboxStore()
  const events: string[] = []
  const store = createNexumAgentReviewFeedbackStore({
    inbox,
    taskExists: () => true,
    publish: (event) => events.push(event.type),
  })
  const input = {
    feedbackID: "feedback-delivery",
    targetTaskID: "task-review",
    filePath: "src/a.ts",
    baseRevision: "base-1",
    headRevision: "head-1",
    startLine: 3,
    endLine: 4,
    side: "head" as const,
    body: "请修复这个分支。",
  }
  const first = await store.create(input)
  const duplicate = await store.create(input)
  const retry = await store.deliver(input.feedbackID)
  const messages = await inbox.read("task-review")

  expect(first.delivery.status).toBe("delivered")
  expect(duplicate.duplicate).toBe(true)
  expect(retry.duplicate).toBe(true)
  expect(messages).toHaveLength(1)
  expect(messages[0]).toMatchObject({ type: "review-feedback", idempotencyKey: "review-feedback:feedback-delivery" })
  expect(messages[0]?.payload).toMatchObject({ feedbackID: "feedback-delivery", filePath: "src/a.ts", startLine: 3, side: "head" })
  expect(events).toEqual(["review.feedback.created", "review.feedback.delivered"])
})

test("Session 目标通过 prompt admission 接收同一份结构化反馈", async () => {
  const admissions: string[] = []
  const store = createNexumAgentReviewFeedbackStore({
    sessionExists: () => true,
    promptAdmission: async (sessionID, input) => {
      admissions.push(`${sessionID}:${input.feedback.feedbackID}:${input.feedback.startLine}`)
    },
  })
  const result = await store.create({
    feedbackID: "feedback-session",
    targetSessionID: "session-review",
    filePath: "src/session.ts",
    baseRevision: "base-1",
    headRevision: "head-1",
    startLine: 8,
    endLine: 8,
    side: "base",
    body: "请检查这里。",
  })

  expect(result.delivery.status).toBe("delivered")
  expect(admissions).toEqual(["session-review:feedback-session:8"])
})

test("Store 只在唯一映射时更新当前行号，stale/ambiguous 保留原始定位", async () => {
  const store = createNexumAgentReviewFeedbackStore({ taskExists: () => true })
  await store.create({
    feedbackID: "feedback-remap",
    targetTaskID: "task-review",
    filePath: "src/a.ts",
    baseRevision: "base-1",
    headRevision: "head-1",
    startLine: 2,
    endLine: 2,
    side: "head",
    body: "请修复。",
  })
  const active = store.remap({
    feedbackID: "feedback-remap",
    oldText: "const a = 1;\nrun();\n",
    newText: "// moved\nconst a = 1;\nrun();\n",
    newRevision: "head-2",
  })
  expect(active.feedback).toMatchObject({ status: "active", startLine: 3, headRevision: "head-2" })

  const stale = store.remap({
    feedbackID: "feedback-remap",
    oldText: "const a = 1;\nrun();\n",
    newText: "const a = 1;\nreturn;\n",
    newRevision: "head-3",
  })
  expect(stale.feedback).toMatchObject({ status: "stale", startLine: 3, headRevision: "head-2" })
  expect(stale.mapping.original).toMatchObject({ revision: "head-2", startLine: 3 })
})
