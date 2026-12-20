import { expect, test } from "bun:test"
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
