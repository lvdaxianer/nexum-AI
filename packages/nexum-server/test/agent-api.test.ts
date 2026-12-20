import { afterEach, expect, test } from "bun:test"
import { createNexumAgentRegistry } from "@nexum/core"
import { NEXUM_AGENT_PROTOCOL_VERSION } from "@nexum/protocol"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("注册、查询和检查外部 Agent，响应不包含凭证值", async () => {
  const registry = createNexumAgentRegistry()
  const server = await startNexumServer({ port: 0, agentRegistry: registry })
  servers.push(server)

  const registered = await fetch(new URL("/api/experimental/nexum/agents", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "remote-coder",
      displayName: "Remote Coder",
      roles: ["coder"],
      capabilities: ["text", "streaming", "code_edit"],
      endpoint: "https://agent.example.test/v1",
      authRef: "secret://remote-coder/api-key",
    }),
  })
  const registeredBody = (await registered.json()) as { data: Record<string, unknown> }

  expect(registered.status).toBe(200)
  expect(registeredBody.data).toMatchObject({
    id: "remote-coder",
    adapterID: "http-agent",
    protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
    transport: "http",
    authRef: "secret://remote-coder/api-key",
  })
  expect(registeredBody.data).not.toHaveProperty("credential")

  const listed = await fetch(new URL("/api/experimental/nexum/agents", server.url))
  const listedBody = (await listed.json()) as { data: readonly Record<string, unknown>[] }
  expect(listed.status).toBe(200)
  expect(listedBody.data).toHaveLength(1)

  const health = await fetch(new URL("/api/experimental/nexum/agents/remote-coder/health", server.url))
  const healthBody = (await health.json()) as { data: Record<string, unknown> }
  expect(health.status).toBe(200)
  expect(healthBody.data).toMatchObject({
    id: "remote-coder",
    status: "available",
    transport: "http",
    source: "registry",
  })
  expect(healthBody.data.checkedAt).toBeString()
})

test("拒绝带查询参数或凭证值的外部 Agent endpoint", async () => {
  const server = await startNexumServer({ port: 0, agentRegistry: createNexumAgentRegistry() })
  servers.push(server)

  const response = await fetch(new URL("/api/experimental/nexum/agents", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "unsafe-agent",
      displayName: "Unsafe Agent",
      roles: ["coder"],
      capabilities: ["text"],
      endpoint: "https://user:password@agent.example.test/v1?token=secret",
    }),
  })

  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({ errorCode: "NEXUM_AGENT_INVALID_REQUEST" })
})
