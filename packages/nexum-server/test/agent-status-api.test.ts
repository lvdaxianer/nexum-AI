import { afterEach, expect, test } from "bun:test"
import { createNexumAgentRegistry } from "@nexum/core"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("更新外部 Agent 的状态和能力快照，并阻止禁用 Agent 被解析", async () => {
  const registry = createNexumAgentRegistry()
  const server = await startNexumServer({ port: 0, agentRegistry: registry })
  servers.push(server)
  const endpoint = new URL("/api/experimental/nexum/agents", server.url)

  const created = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "remote-coder",
      displayName: "Remote Coder",
      roles: ["coder"],
      capabilities: ["text", "streaming"],
      endpoint: "https://agent.example.test/v1",
    }),
  })
  expect(created.status).toBe(200)

  const disabled = await fetch(new URL("/api/experimental/nexum/agents/remote-coder", server.url), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ disabled: true, capabilities: ["text", "plan"] }),
  })
  const disabledBody = (await disabled.json()) as { data: { status: string; capabilities: readonly string[] } }
  expect(disabled.status).toBe(200)
  expect(disabledBody.data).toMatchObject({ status: "disabled", capabilities: ["text", "plan"] })
  expect(() => registry.resolve("remote-coder")).toThrow(expect.objectContaining({ code: "disabled_agent" }))

  const health = await fetch(new URL("/api/experimental/nexum/agents/remote-coder/health", server.url))
  const healthBody = (await health.json()) as { data: { status: string; capabilities: readonly string[] } }
  expect(healthBody.data).toMatchObject({ status: "disabled", capabilities: ["text", "plan"] })

  const enabled = await fetch(new URL("/api/experimental/nexum/agents/remote-coder", server.url), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "available" }),
  })
  expect(enabled.status).toBe(200)
  expect(registry.resolve("remote-coder").descriptor.status).toBe("available")
})

test("拒绝互相冲突或未知的 Agent 状态更新", async () => {
  const registry = createNexumAgentRegistry()
  const server = await startNexumServer({ port: 0, agentRegistry: registry })
  servers.push(server)
  await fetch(new URL("/api/experimental/nexum/agents", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "remote-coder",
      displayName: "Remote Coder",
      roles: ["coder"],
      capabilities: ["text"],
      endpoint: "https://agent.example.test/v1",
    }),
  })

  const response = await fetch(new URL("/api/experimental/nexum/agents/remote-coder", server.url), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ disabled: true, status: "available" }),
  })
  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({ errorCode: "NEXUM_AGENT_INVALID_REQUEST" })
})
