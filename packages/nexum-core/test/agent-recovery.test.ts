import { expect, test } from "bun:test"
import {
  createNexumAgentBindingStore,
  createNexumAgentRecoveryCoordinator,
  NexumAgentRecoveryError,
} from "../src/agent-recovery.ts"

const binding = {
  executionID: "execution-1",
  dispatchID: "dispatch-1",
  taskID: "task-1",
  agentID: "codex",
  providerSessionID: "thread-1",
  status: "disconnected" as const,
  lastAcceptedInputID: "input-1",
  lastSettledTurnID: "turn-1",
  checkpoint: { format: "codex.thread.v1", valueRef: "codex://thread/thread-1", digest: "sha256:cp" },
  updatedAt: "2026-12-20T00:00:00.000Z",
}

test("持久化 AgentBinding 并关联 execution claim，优先恢复同一 Provider Session", async () => {
  const store = createNexumAgentBindingStore()
  await store.save(binding)
  const coordinator = createNexumAgentRecoveryCoordinator({ store, maxAttempts: 3 })

  await expect(store.get("dispatch-1")).resolves.toMatchObject({ executionID: "execution-1", lastSettledTurnID: "turn-1" })
  await expect(coordinator.plan({ dispatchID: "dispatch-1", providerID: "codex", resumeAvailable: true })).resolves.toMatchObject({
    action: "resume",
    providerSessionID: "thread-1",
    attempt: 1,
  })
})

test("resume 不可用时使用 checkpoint 摘要 continue，切换厂商时不传原始上下文", async () => {
  const store = createNexumAgentBindingStore({ initial: [binding] })
  const coordinator = createNexumAgentRecoveryCoordinator({ store, maxAttempts: 3 })

  await expect(coordinator.plan({ dispatchID: "dispatch-1", providerID: "codex", resumeAvailable: false })).resolves.toMatchObject({
    action: "continue",
    checkpointSummary: "Provider Session thread-1 的最后已接受输入 input-1，最后结算 turn-1；请从 checkpoint 继续。",
  })
  await expect(coordinator.plan({ dispatchID: "dispatch-1", providerID: "claude", resumeAvailable: true, providerSwitch: true })).resolves.toMatchObject({
    action: "provider_switch",
    checkpointSummary: "Provider Session thread-1 的最后已接受输入 input-1，最后结算 turn-1；请从 checkpoint 继续。",
  })
})

test("clean retry、race 和 attempt budget 都是显式策略，耗尽后不伪造完成", async () => {
  const coordinator = createNexumAgentRecoveryCoordinator({ maxAttempts: 2 })

  await expect(coordinator.plan({ dispatchID: "dispatch-2", providerID: "codex", requestedAction: "clean_retry" })).resolves.toMatchObject({ action: "clean_retry", attempt: 1 })
  await expect(coordinator.plan({ dispatchID: "dispatch-2", providerID: "codex", requestedAction: "race", attempt: 2 })).resolves.toMatchObject({ action: "race", attempt: 2 })
  await expect(coordinator.plan({ dispatchID: "dispatch-2", providerID: "codex", attempt: 3 })).rejects.toThrow(NexumAgentRecoveryError)
})

test("未知 binding 的恢复状态可见，不能被当作成功完成", async () => {
  const coordinator = createNexumAgentRecoveryCoordinator({ maxAttempts: 3 })
  const plan = await coordinator.plan({ dispatchID: "dispatch-new", providerID: "codex", resumeAvailable: true })

  expect(plan.action).toBe("clean_retry")
  expect(plan.completed).toBe(false)
  expect(plan.providerSessionID).toBeUndefined()
})
