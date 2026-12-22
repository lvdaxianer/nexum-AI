import { expect, test } from "bun:test"
import { remapNexumAgentReviewFeedback } from "../src/agent-review-remap.ts"

const feedback = {
  feedbackID: "feedback-map",
  targetTaskID: "task-review",
  filePath: "src/a.ts",
  baseRevision: "base-1",
  headRevision: "head-1",
  startLine: 2,
  endLine: 3,
  side: "head" as const,
  body: "请修复。",
  status: "active" as const,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
}

test("唯一匹配时更新到新行号并保留原始定位", () => {
  const result = remapNexumAgentReviewFeedback({
    feedback,
    oldText: "const a = 1;\nif (a) {\n  run();\n}\n",
    newText: "// moved\nconst a = 1;\nif (a) {\n  run();\n}\n",
    newRevision: "head-2",
  })
  expect(result.status).toBe("active")
  expect(result.original).toMatchObject({ revision: "head-1", startLine: 2, endLine: 3 })
  expect(result.mapped).toMatchObject({ revision: "head-2", startLine: 3, endLine: 4 })
})

test("删除原始代码时标记 stale，不伪造新行号", () => {
  const result = remapNexumAgentReviewFeedback({
    feedback,
    oldText: "const a = 1;\nif (a) {\n  run();\n}\n",
    newText: "const a = 1;\nreturn;\n",
    newRevision: "head-2",
  })
  expect(result).toMatchObject({ status: "stale", original: { revision: "head-1", startLine: 2, endLine: 3 }, candidates: [] })
  expect(result.mapped).toBeUndefined()
})

test("多个候选匹配时标记 ambiguous，即使有上下文也不静默选择", () => {
  const result = remapNexumAgentReviewFeedback({
    feedback: { ...feedback, context: "if (a) {\n  run();" },
    oldText: "if (a) {\n  run();\n}\n",
    newText: "if (a) {\n  run();\n}\nif (a) {\n  run();\n}\n",
    newRevision: "head-2",
  })
  expect(result.status).toBe("ambiguous")
  expect(result.candidates).toHaveLength(2)
  expect(result.mapped).toBeUndefined()
})
