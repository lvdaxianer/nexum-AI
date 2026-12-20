import { afterEach, expect, test } from "bun:test"
import { createNexumAgentReviewFeedbackStore } from "@nexum/core"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("POST review-feedback 接收结构化 diff 定位并保持 feedback ID 幂等", async () => {
  const store = createNexumAgentReviewFeedbackStore({ taskExists: (taskID) => taskID === "task-review" })
  const server = await startNexumServer({ port: 0, agentReviewFeedbackStore: store })
  servers.push(server)
  const body = {
    feedbackID: "feedback-http-1",
    targetTaskID: "task-review",
    filePath: "src/index.ts",
    baseRevision: "base-1",
    headRevision: "head-1",
    startLine: 20,
    endLine: 20,
    side: "head",
    body: "请处理这个分支。",
  }
  const first = await fetch(new URL("/api/experimental/nexum/review-feedback", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const duplicate = await fetch(new URL("/api/experimental/nexum/review-feedback", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  expect(first.status).toBe(200)
  expect(await first.json()).toMatchObject({ data: { feedback: { feedbackID: "feedback-http-1", status: "active" }, duplicate: false } })
  expect(duplicate.status).toBe(200)
  expect(await duplicate.json()).toMatchObject({ data: { duplicate: true } })
})

test("缺少文件、revision 或行定位时返回稳定 invalid-feedback 错误", async () => {
  const store = createNexumAgentReviewFeedbackStore({ taskExists: () => true })
  const server = await startNexumServer({ port: 0, agentReviewFeedbackStore: store })
  servers.push(server)
  const response = await fetch(new URL("/api/experimental/nexum/review-feedback", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ feedbackID: "feedback-invalid", targetTaskID: "task-review", body: "缺定位" }),
  })
  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({ errorCode: "NEXUM_REVIEW_FEEDBACK_INVALID" })
})
