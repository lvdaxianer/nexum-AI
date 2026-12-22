import { expect, test } from "bun:test"
import { createNexumAgentPerformanceStore, createNexumAgentRegistry, createNexumAgentSelector, NexumAgentSelectionError, parseNexumAgentRouteProposal } from "../src/index.ts"
import type { AgentDescriptor } from "@nexum/protocol"

function descriptor(id: string, overrides: Partial<AgentDescriptor> = {}): AgentDescriptor {
  return {
    id,
    displayName: id,
    adapterID: `${id}-adapter`,
    protocolVersion: "nexum.agent.v1",
    roles: ["coder"],
    capabilities: ["text", "reasoning", "streaming", "code_edit", "terminal", "structured_events"],
    status: "available",
    transport: "local_process",
    authRef: `${id}-auth`,
    ...overrides,
  }
}

test("Agent Selector 先过滤角色、能力、认证和健康状态，再选择唯一候选", () => {
  const registry = createNexumAgentRegistry({ adapters: [
    { descriptor: descriptor("codex") },
    { descriptor: descriptor("claude", { roles: ["reviewer"] }) },
    { descriptor: descriptor("disabled", { status: "disabled" }) },
    { descriptor: descriptor("missing-capability", { capabilities: ["text"] }) },
  ] })
  const selector = createNexumAgentSelector({ registry })

  const result = selector.select({
    requirements: { requiredRoles: ["coder"], requiredCapabilities: ["code_edit", "terminal"] },
    authenticatedAgentIDs: ["codex"],
    authorizedAgentIDs: ["codex"],
  })

  expect(result.selected.id).toBe("codex")
  expect(result.fallbackUsed).toBe(false)
  expect(result.reason).toContain("硬约束")
  expect(result.candidates.filter((candidate) => candidate.eligible).map((candidate) => candidate.agentID)).toEqual(["codex"])
})

test("两个 coding Agent 都合格时按成功率、延迟和偏好给出可解释评分", () => {
  const registry = createNexumAgentRegistry({ adapters: [
    { descriptor: descriptor("codex") },
    { descriptor: descriptor("claude") },
  ] })
  const performance = createNexumAgentPerformanceStore()
  performance.record({ agentID: "codex", role: "coder", taskType: "coding", projectID: "demo", outcome: "success", latencyMs: 2_000, retries: 0 })
  performance.record({ agentID: "codex", role: "coder", taskType: "coding", projectID: "demo", outcome: "failure", latencyMs: 2_000, retries: 1 })
  performance.record({ agentID: "codex", role: "coder", taskType: "coding", projectID: "demo", outcome: "failure", latencyMs: 2_000, retries: 1 })
  performance.record({ agentID: "claude", role: "coder", taskType: "coding", projectID: "demo", outcome: "success", latencyMs: 500, retries: 0 })
  performance.record({ agentID: "claude", role: "coder", taskType: "coding", projectID: "demo", outcome: "failure", latencyMs: 500, retries: 1 })
  const selector = createNexumAgentSelector({ registry, performance })

  const result = selector.select({
    requirements: { requiredRoles: ["coder"], requiredCapabilities: ["code_edit"] },
    taskType: "coding",
    projectID: "demo",
    preferredAgentIDs: ["claude"],
  })

  expect(result.selected.id).toBe("claude")
  expect(result.score.factors).toMatchObject({ preference: 1 })
  expect(result.score.reasons.join(" ")).toContain("历史成功率")
  expect(result.candidates).toHaveLength(2)
})

test("模型提出不可用 Agent 时不得绕过约束，按 fallback policy 选择或返回稳定错误", () => {
  const registry = createNexumAgentRegistry({ adapters: [
    { descriptor: descriptor("codex") },
    { descriptor: descriptor("claude", { status: "unavailable" }) },
  ] })
  const selector = createNexumAgentSelector({ registry })

  const fallback = selector.select({
    requirements: { requiredCapabilities: ["code_edit"] },
    explicitAgentID: "claude",
    policy: { fallback: "best_eligible" },
  })
  expect(fallback.selected.id).toBe("codex")
  expect(fallback.fallbackUsed).toBe(true)
  expect(fallback.reason).toContain("显式 Agent 不可用")

  expect(() => selector.select({
    requirements: { requiredCapabilities: ["code_edit"] },
    explicitAgentID: "claude",
    policy: { fallback: "none" },
  })).toThrow(NexumAgentSelectionError)
})

test("性能端口按角色、任务类型和项目维度聚合，并为平局提供稳定排序", () => {
  const performance = createNexumAgentPerformanceStore()
  performance.record({ agentID: "codex", role: "coder", taskType: "coding", projectID: "demo", outcome: "success", latencyMs: 100, retries: 0 })
  performance.record({ agentID: "codex", role: "reviewer", taskType: "review", projectID: "demo", outcome: "failure", latencyMs: 900, retries: 2 })

  expect(performance.snapshot({ agentID: "codex", role: "coder", taskType: "coding", projectID: "demo" })).toMatchObject({
    successRate: 1,
    averageLatencyMs: 100,
    retryRate: 0,
  })
  expect(performance.snapshot({ agentID: "codex", role: "coder", taskType: "review", projectID: "demo" })).toBeUndefined()

  const registry = createNexumAgentRegistry({ adapters: [{ descriptor: descriptor("zeta") }, { descriptor: descriptor("alpha") }] })
  const result = createNexumAgentSelector({ registry }).select({ requirements: { requiredCapabilities: ["code_edit"] } })
  expect(result.selected.id).toBe("alpha")
})

test("Router proposal 先做结构化校验，用户显式选择优先且不能绕过硬约束", () => {
  const registry = createNexumAgentRegistry({ adapters: [
    { descriptor: descriptor("codex") },
    { descriptor: descriptor("claude") },
  ] })
  const selector = createNexumAgentSelector({ registry })
  const proposal = parseNexumAgentRouteProposal('{"agentID":"codex","role":"coder","requiredCapabilities":["code_edit"],"reason":"coding"}')

  expect(selector.selectProposal({
    requirements: { requiredCapabilities: ["code_edit"] },
    explicitAgentID: "claude",
  }, proposal).selected.id).toBe("claude")
  expect(() => parseNexumAgentRouteProposal('{"agentID":"missing","role":"unknown"}')).toThrow(NexumAgentSelectionError)
})
