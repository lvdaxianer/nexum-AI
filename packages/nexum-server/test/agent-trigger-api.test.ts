import { afterEach, expect, test } from "bun:test"
import { createNexumAgentInboxStore, createNexumAgentTriggerIntake } from "@nexum/core"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("POST trigger intake 接收外部 delivery，重复 delivery 幂等且进入 Durable Inbox", async () => {
  const inbox = createNexumAgentInboxStore()
  const intake = createNexumAgentTriggerIntake({ inbox, taskExists: (taskID) => taskID === "task-review" })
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
  const server = await startNexumServer({ port: 0, agentTriggerIntake: intake })
  servers.push(server)

  const body = {
    deliveryID: "delivery-http-1",
    source: "github",
    eventType: "pull_request.opened",
    actor: "github:alice",
    subject: "repo:acme/app#42",
    occurredAt: "2026-12-20T00:00:00.000Z",
    payload: { repository: "acme/app", action: "opened" },
  }
  const first = await fetch(new URL("/api/experimental/nexum/triggers", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const duplicate = await fetch(new URL("/api/experimental/nexum/triggers", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const firstBody = (await first.json()) as { data: Record<string, unknown> }
  const duplicateBody = (await duplicate.json()) as { data: Record<string, unknown> }

  expect(first.status).toBe(200)
  expect(firstBody.data).toMatchObject({ duplicate: false, deliveryID: "delivery-http-1", matchedRules: ["rule-review"], wakeups: ["task-review"] })
  expect(duplicate.status).toBe(200)
  expect(duplicateBody.data).toMatchObject({ duplicate: true, deliveryID: "delivery-http-1" })
  expect((await inbox.read("task-review")).map((message) => message.id)).toEqual(["trigger:delivery-http-1:rule-review"])
})

test("未配置 Trigger Intake 或请求结构无效时返回稳定 HTTP 错误", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const unavailable = await fetch(new URL("/api/experimental/nexum/triggers", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  })
  expect(unavailable.status).toBe(503)
  expect(await unavailable.json()).toMatchObject({ errorCode: "NEXUM_TRIGGER_INTAKE_NOT_CONFIGURED" })

  const intake = createNexumAgentTriggerIntake()
  const configured = await startNexumServer({ port: 0, agentTriggerIntake: intake })
  servers.push(configured)
  const invalid = await fetch(new URL("/api/experimental/nexum/triggers", configured.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deliveryID: "bad" }),
  })
  expect(invalid.status).toBe(400)
  expect(await invalid.json()).toMatchObject({ errorCode: "NEXUM_TRIGGER_INVALID_REQUEST" })
})
