import { expect, test } from "bun:test"
import {
  evaluateNexumAgentFleetGate,
  runNexumAgentFleetWorkload,
} from "../src/agent-fleet-performance.ts"

test("Fleet workload 使用 FakeAdapter 和隔离 Inbox，输出可比较的完整指标", async () => {
  const metrics = await runNexumAgentFleetWorkload({ workspaceCount: 2, sessionsPerWorkspace: 2, eventsPerSession: 3 })

  expect(metrics).toMatchObject({
    workloadVersion: "nexum.agent-fleet.synthetic.v1",
    workspaceCount: 2,
    activeSessions: 4,
    invalidEventPublishes: 0,
    invalidWakeups: 0,
    duplicateConsumptions: 0,
    noOpStoreNotifications: 0,
  })
  expect(metrics.eventsPublished).toBeGreaterThan(0)
  expect(metrics.storeNotifications).toBe(4)
  expect(metrics.residentMemoryBytesPerChat).toBeGreaterThanOrEqual(0)
})

test("所有指标在阈值内返回 PASS(0)，超阈值返回 FAIL(1)", () => {
  const metrics = {
    workspaceCount: 1,
    activeSessions: 1,
    eventsPublished: 3,
    storeNotifications: 2,
    noOpStoreNotifications: 0,
    invalidEventPublishes: 0,
    invalidWakeups: 0,
    duplicateConsumptions: 0,
    durationMs: 4,
    residentMemoryBytesPerChat: 100,
  } as const
  expect(evaluateNexumAgentFleetGate(metrics, {
    maxStoreNotifications: 2,
    maxNoOpStoreNotifications: 0,
    maxInvalidEventPublishes: 0,
    maxInvalidWakeups: 0,
    maxDuplicateConsumptions: 0,
    maxDurationMs: 5,
    maxResidentMemoryBytesPerChat: 100,
  })).toMatchObject({ status: "PASS", exitCode: 0, failures: [] })
  expect(evaluateNexumAgentFleetGate({ ...metrics, invalidWakeups: 1 }, {
    maxStoreNotifications: 2,
    maxNoOpStoreNotifications: 0,
    maxInvalidEventPublishes: 0,
    maxInvalidWakeups: 0,
    maxDuplicateConsumptions: 0,
    maxDurationMs: 5,
    maxResidentMemoryBytesPerChat: 100,
  })).toMatchObject({ status: "FAIL", exitCode: 1, failures: [{ metric: "invalidWakeups", actual: 1, threshold: 0 }] })
})

test("关键指标缺失返回 INCOMPLETE(2)，不能误报 PASS", () => {
  const result = evaluateNexumAgentFleetGate({ workspaceCount: 1, activeSessions: 1 })
  expect(result).toMatchObject({ status: "INCOMPLETE", exitCode: 2 })
  expect(result.missing.length).toBeGreaterThan(0)
})
