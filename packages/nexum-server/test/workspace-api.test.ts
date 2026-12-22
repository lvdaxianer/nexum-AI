import { afterEach, expect, test } from "bun:test"
import { createEmbeddedRuntime } from "@nexum/application"
import { createMemoryPersistence } from "@nexum/persistence-memory"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("creates and reads a todo work item through the experimental lifecycle API", async () => {
  const persistence = createMemoryPersistence()
  const runtime = createEmbeddedRuntime({ persistence })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const capabilities = await fetch(new URL("/api/nexum/capabilities", server.url))
  const capabilitiesBody = (await capabilities.json()) as { data: { capabilities: readonly { id: string; version: string; status: string; operations: readonly string[] }[] } }
  expect(capabilities.status).toBe(200)
  expect(capabilitiesBody.data.capabilities).toContainEqual({
    id: "workspace_lifecycle",
    version: "1",
    status: "enabled",
    operations: ["todo.create", "work_item.list", "work_item.get", "work_item.events", "workspace.get", "workspace.integrate", "workspace.cleanup"],
  })

  const created = await fetch(new URL("/api/experimental/nexum/work-items/todo", server.url), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-trace-id": "trace_workspace_api_001",
      "idempotency-key": "todo_api_001",
    },
    body: JSON.stringify({
      title: "实现 workspace 生命周期 API",
      description: "通过协议创建一个可追踪的 Todo。",
      providerRef: {
        provider: "github",
        repository: "nexum-ai",
        externalID: "#123",
      },
    }),
  })
  const createdBody = (await created.json()) as { data: { workItem: { workItemID: string }; mission: { missionID: string }; attempt: { attemptID: string } } }

  expect(created.status).toBe(200)
  expect(created.headers.get("x-trace-id")).toBe("trace_workspace_api_001")
  expect(createdBody.data.workItem).toMatchObject({
    kind: "todo",
    title: "实现 workspace 生命周期 API",
    providerRef: { provider: "github", repository: "nexum-ai", externalID: "#123" },
  })

  const repeated = await fetch(new URL("/api/experimental/nexum/work-items/todo", server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "todo_api_001" },
    body: JSON.stringify({ title: "这次重试的内容会被忽略" }),
  })
  const repeatedBody = (await repeated.json()) as { data: { workItem: { workItemID: string } } }
  expect(repeated.status).toBe(200)
  expect(repeatedBody.data.workItem.workItemID).toBe(createdBody.data.workItem.workItemID)

  const listed = await fetch(new URL("/api/experimental/nexum/work-items", server.url))
  const listedBody = (await listed.json()) as { data: { workItems: readonly { workItemID: string }[] } }
  expect(listed.status).toBe(200)
  expect(listedBody.data.workItems).toHaveLength(1)

  const detail = await fetch(new URL(`/api/experimental/nexum/work-items/${createdBody.data.workItem.workItemID}`, server.url))
  const detailBody = (await detail.json()) as { data: { missions: readonly { missionID: string; attempts: readonly { attemptID: string }[] }[] } }
  expect(detail.status).toBe(200)
  expect(detailBody.data.missions).toHaveLength(1)
  expect(detailBody.data.missions[0]).toMatchObject({
    missionID: createdBody.data.mission.missionID,
    attempts: [{ attemptID: createdBody.data.attempt.attemptID, workspaces: [] }],
  })

  const eventsResponse = await fetch(new URL(`/api/experimental/nexum/work-items/${createdBody.data.workItem.workItemID}/events`, server.url), {
    headers: { accept: "text/event-stream" },
  })
  expect(eventsResponse.status).toBe(200)
  expect(eventsResponse.headers.get("content-type")).toContain("text/event-stream")
  const reader = eventsResponse.body!.getReader()
  const decoder = new TextDecoder()
  let eventText = ""
  while (!eventText.includes("mission.created")) {
    const chunk = await reader.read()
    if (chunk.done) break
    eventText += decoder.decode(chunk.value, { stream: true })
  }
  await reader.cancel()
  expect(eventText).toContain("work-item.created")
  expect(eventText).toContain("mission.created")
})

test("returns workspace details and stable errors from the experimental lifecycle API", async () => {
  const persistence = createMemoryPersistence()
  const runtime = createEmbeddedRuntime({ persistence })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const created = await persistence.workspaceLifecycle!.workItems.create({ kind: "todo", title: "准备 workspace" })
  const mission = await persistence.workspaceLifecycle!.missions.create({ workItemID: created.workItemID, objective: created.title })
  const attempt = await persistence.workspaceLifecycle!.attempts.create({ missionID: mission.missionID })
  const workspace = await persistence.workspaceLifecycle!.workspaces.create({
    backend: "filesystem",
    path: "/tmp/nexum-workspace-api",
    workItemID: created.workItemID,
    missionID: mission.missionID,
    attemptID: attempt.attemptID,
    branch: "todo/api",
  })

  const response = await fetch(new URL(`/api/experimental/nexum/workspaces/${workspace.workspaceID}`, server.url))
  const body = (await response.json()) as { data: { workspaceID: string; workItem: { workItemID: string }; mission: { missionID: string }; attempt: { attemptID: string } } }
  expect(response.status).toBe(200)
  expect(body.data).toMatchObject({
    workspaceID: workspace.workspaceID,
    workItem: { workItemID: created.workItemID },
    mission: { missionID: mission.missionID },
    attempt: { attemptID: attempt.attemptID },
  })

  const missing = await fetch(new URL("/api/experimental/nexum/workspaces/missing", server.url), {
    headers: { "x-trace-id": "trace_workspace_api_404" },
  })
  expect(missing.status).toBe(404)
  expect(missing.headers.get("x-trace-id")).toBe("trace_workspace_api_404")
  expect(await missing.json()).toMatchObject({ errorCode: "NEXUM_WORKSPACE_NOT_FOUND" })

  const invalid = await fetch(new URL("/api/experimental/nexum/work-items/todo", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "   " }),
  })
  expect(invalid.status).toBe(400)
  expect(await invalid.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
})
