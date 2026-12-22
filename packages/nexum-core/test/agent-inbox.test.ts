import { expect, test } from "bun:test"
import { createNexumAgentInboxStore, NexumAgentInboxError } from "../src/agent-inbox.ts"

test("Inbox 按接收方顺序持久化消息并通过幂等键去重", async () => {
  const inbox = createNexumAgentInboxStore({ now: () => 1000 })
  const input = {
    id: "message-1",
    recipientTaskID: "task-b",
    senderTaskID: "task-a",
    type: "dependency-ready" as const,
    payload: { taskID: "task-a", dispatchID: "dispatch-a", status: "completed" },
    idempotencyKey: "dependency:task-a:dispatch-a",
    createdAt: new Date(1000).toISOString(),
  }

  const first = await inbox.enqueue(input)
  const duplicate = await inbox.enqueue({ ...input, id: "different-id" })
  expect(duplicate).toEqual(first)
  expect((await inbox.read("task-b")).map((item) => item.id)).toEqual(["message-1"])
})

test("消费者忙碌或重启前未 ack 时消息保持可恢复且不会重复 ack", async () => {
  let now = 1000
  const inbox = createNexumAgentInboxStore({ now: () => now, leaseMs: 100, maxAttempts: 2 })
  await inbox.enqueue({
    id: "message-1",
    recipientTaskID: "task-b",
    type: "ask",
    payload: { question: "ready?" },
    idempotencyKey: "ask-1",
    createdAt: new Date(now).toISOString(),
  })

  const claimed = await inbox.claim("task-b")
  expect(claimed?.status).toBe("processing")
  expect(await inbox.claim("task-b")).toBeUndefined()
  await inbox.fail(claimed!.id)
  expect((await inbox.read("task-b")).map((item) => item.status)).toEqual(["pending"])

  const snapshot = inbox.snapshot()
  const restarted = createNexumAgentInboxStore({ now: () => now, initial: snapshot, leaseMs: 100, maxAttempts: 2 })
  const retried = await restarted.claim("task-b")
  expect(retried?.attempt).toBe(2)
  now = 1201
  await expect(restarted.ack(retried!.id)).resolves.toMatchObject({ status: "acked" })
  await expect(restarted.ack(retried!.id)).resolves.toMatchObject({ status: "acked" })
})

test("达到重试预算后进入 failed，非法 ack 不产生副作用", async () => {
  const inbox = createNexumAgentInboxStore({ now: () => 1000, maxAttempts: 1 })
  await inbox.enqueue({
    id: "message-1",
    recipientTaskID: "task-b",
    type: "control",
    payload: { operation: "cancel" },
    idempotencyKey: "control-1",
    createdAt: new Date(1000).toISOString(),
  })
  await expect(inbox.ack("message-1")).rejects.toThrow(NexumAgentInboxError)
  const claimed = await inbox.claim("task-b")
  await inbox.fail(claimed!.id)
  expect((await inbox.get(claimed!.id))?.status).toBe("failed")
})
