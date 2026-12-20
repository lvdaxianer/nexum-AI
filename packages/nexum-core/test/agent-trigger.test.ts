import { expect, test } from "bun:test"
import { createNexumAgentInboxStore } from "../src/agent-inbox.ts"
import { createNexumAgentTriggerIntake, NexumAgentTriggerError } from "../src/agent-trigger.ts"

test("actor action 使用 from/subject 过滤，delivery ID 重放不会重复 Inbox", async () => {
  const inbox = createNexumAgentInboxStore()
  const intake = createNexumAgentTriggerIntake({ inbox })
  intake.registerRule({
    id: "rule-review",
    kind: "actor_action",
    eventType: "pull_request.opened",
    from: "github:alice",
    subject: "repo:acme/app#42",
    targetTaskID: "task-review",
    targetAgentID: "claude",
    reactiveWakeup: true,
  })
  intake.setReactiveWakeup("claude", true)

  const input = {
    deliveryID: "delivery-1",
    source: "github",
    eventType: "pull_request.opened",
    actor: "github:alice",
    subject: "repo:acme/app#42",
    occurredAt: "2026-12-20T00:00:00.000Z",
    payload: { repository: "acme/app", action: "opened" },
  } as const
  const first = await intake.ingest(input)
  const duplicate = await intake.ingest(input)
  expect(first.duplicate).toBe(false)
  expect(duplicate).toMatchObject({ ...first, duplicate: true })
  expect((await inbox.read("task-review")).map((message) => message.id)).toEqual(["trigger:delivery-1:rule-review"])
})

test("state change 必须有 subject，不能使用 from 过滤；不支持 reactive wakeup 时只保留 pending", async () => {
  const inbox = createNexumAgentInboxStore()
  const intake = createNexumAgentTriggerIntake({ inbox })
  intake.registerRule({
    id: "rule-ci",
    kind: "state_change",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    targetTaskID: "task-ci",
    targetAgentID: "external-agent",
    reactiveWakeup: true,
  })
  intake.setReactiveWakeup("external-agent", false)

  const result = await intake.ingest({
    deliveryID: "delivery-2",
    source: "github",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    state: "passed",
    occurredAt: "2026-12-20T00:00:00.000Z",
    payload: { status: "passed" },
  })
  expect(result.matchedRules).toEqual(["rule-ci"])
  expect(result.wakeups).toEqual([])
  expect((await inbox.read("task-ci")).map((message) => message.status)).toEqual(["pending"])
})

test("delivery 不存在、规则冲突或目标 Session 缺失时显式失败，不静默创建任务", async () => {
  const inbox = createNexumAgentInboxStore()
  const intake = createNexumAgentTriggerIntake({ inbox })
  expect(() => intake.registerRule({
    id: "rule-missing",
    kind: "state_change",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    targetTaskID: "",
    targetAgentID: "agent",
    reactiveWakeup: true,
  })).toThrow(NexumAgentTriggerError)
  intake.registerRule({
    id: "rule-valid",
    kind: "state_change",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    targetTaskID: "task-ci",
    targetAgentID: "agent",
    reactiveWakeup: false,
  })
  await expect(intake.ingest({
    deliveryID: "delivery-3",
    source: "github",
    eventType: "ci.finished",
    occurredAt: "2026-12-20T00:00:00.000Z",
    payload: {},
  })).rejects.toThrow(NexumAgentTriggerError)
  await expect(intake.ingest({
    deliveryID: "delivery-4",
    source: "github",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    occurredAt: "2026-12-20T00:00:00.000Z",
    payload: {},
  })).resolves.toMatchObject({ matchedRules: ["rule-valid"] })

  const missingTask = createNexumAgentTriggerIntake({ inbox: createNexumAgentInboxStore(), taskExists: () => false })
  missingTask.registerRule({
    id: "rule-no-task",
    kind: "state_change",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    targetTaskID: "task-gone",
    targetAgentID: "agent",
    reactiveWakeup: false,
  })
  await expect(missingTask.ingest({
    deliveryID: "delivery-5",
    source: "github",
    eventType: "ci.finished",
    subject: "repo:acme/app#42",
    occurredAt: "2026-12-20T00:00:00.000Z",
    payload: {},
  })).rejects.toThrow(NexumAgentTriggerError)
})
