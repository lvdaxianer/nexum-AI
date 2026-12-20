import { expect, test } from "bun:test"
import { createInMemoryWorkspaceLifecycleStores } from "@nexum/persistence-memory"
import { createNexumWorkspaceLifecycleService } from "../src/workspace-lifecycle.ts"

test("creates a built-in Todo with stable identity and idempotent lifecycle events", async () => {
  const events: { readonly type: string; readonly data: Record<string, unknown> }[] = []
  const service = createNexumWorkspaceLifecycleService({
    stores: createInMemoryWorkspaceLifecycleStores(),
    publish: async (event) => {
      events.push(event)
    },
  })

  const first = await service.createTodo({ title: "创建一个测试 Todo", requestID: "todo-backend-001", sessionID: "session_001" })
  const duplicate = await service.createTodo({ title: "不应覆盖原 Todo", requestID: "todo-backend-001", sessionID: "session_001" })

  expect(duplicate).toEqual(first)
  expect(first.workItem).toMatchObject({
    kind: "todo",
    status: "backlog",
    title: "创建一个测试 Todo",
  })
  expect(first.mission).toMatchObject({
    workItemID: first.workItem.workItemID,
    status: "pending",
  })
  expect(first.attempt).toMatchObject({
    missionID: first.mission.missionID,
    status: "requested",
  })
  expect(events.map((event) => event.type)).toEqual(["work-item.created", "mission.created"])
})
