import { expect, test } from "bun:test"
import { NEXUM_AGENT_PROTOCOL_VERSION } from "@nexum/protocol"
import { createNexumAgentRegistry, type NexumAgentAdapter } from "@nexum/core"
import { createEmbeddedRuntime } from "../src/index.ts"

const model = {
  async *prompt() {
    yield { type: "completed" as const }
  },
}

test("Embedded Runtime 默认在组合层注册 LocalForkAdapter", async () => {
  const runtime = createEmbeddedRuntime({ model })

  expect(runtime.agentRegistry.resolve("local-fork").descriptor).toMatchObject({
    id: "local-fork",
    adapterID: "local-fork",
    protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
  })
  expect(runtime.agentExecutor).toBeDefined()
  expect(runtime.agentCoordinator).toBeDefined()

  await runtime.close()
})

test("Application 保留调用方注入的 Agent Registry，不让 Core 创建具体适配器", async () => {
  const adapter: NexumAgentAdapter = {
    descriptor: {
      id: "external-agent",
      displayName: "External Agent",
      adapterID: "http-agent",
      protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
      roles: ["reviewer"],
      capabilities: ["text", "structured_events"],
      status: "available",
      transport: "http",
      authRef: "secret://external/default",
    },
  }
  const registry = createNexumAgentRegistry({ adapters: [adapter] })
  const runtime = createEmbeddedRuntime({ model, agentRegistry: registry })

  expect(runtime.agentRegistry).toBe(registry)
  expect(runtime.agentRegistry.resolve("external-agent")).toBe(adapter)
  expect(runtime.agentRegistry.getDescriptor("local-fork")).toBeUndefined()

  await runtime.close()
})
