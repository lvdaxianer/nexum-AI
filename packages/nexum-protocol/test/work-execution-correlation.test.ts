import { expect, test } from "bun:test"
import type {
  NexumPromptQueueEventData,
  NexumRunSettledEventData,
  NexumSubagentResultReadyEventData,
  NexumWorkItemCorrelation,
} from "../src/index.js"

const correlation: NexumWorkItemCorrelation = {
  workItemID: "todo_001",
  missionID: "mission_001",
  attemptID: "attempt_001",
  workspaceID: "workspace_001",
}

test("keeps work correlation optional and stable across existing event summaries", () => {
  const prompt: NexumPromptQueueEventData = {
    promptID: "prompt_001",
    executionID: "execution_001",
    status: "queued",
    correlation,
  }
  const settled: NexumRunSettledEventData = {
    result: "completed",
    task: {
      executionID: "execution_001",
      status: "final",
      correlation,
    },
  }
  const result: NexumSubagentResultReadyEventData = {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    executionID: "execution_001",
    resultID: "result_001",
    status: "completed",
    correlation,
  }

  expect(prompt.correlation).toEqual(correlation)
  expect(settled.task?.correlation).toEqual(correlation)
  expect(result.correlation).toEqual(correlation)
})
