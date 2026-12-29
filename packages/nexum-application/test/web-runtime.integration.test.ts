import { expect, test } from "bun:test"
import type { ModelPort } from "@nexum/core"
import { createEmbeddedRuntime } from "../src/index.ts"
import { createMemoryPersistence } from "@nexum/persistence-memory"
import { createNexumWebBindingRegistry, type NexumWebSearchProvider } from "@nexum/web"

function completedModel(prompts: string[][]): ModelPort {
  return {
    async *prompt(input) {
      prompts.push(input.tools?.map((tool) => tool.name) ?? [])
      yield { type: "completed" }
    },
  }
}

test("Runtime without Web binding does not expose Web tools", async () => {
  const prompts: string[][] = []
  const runtime = createEmbeddedRuntime({ model: completedModel(prompts) })
  const session = await runtime.sessionService.create({ directory: process.cwd() })

  await runtime.codingLoop.run({ sessionID: session.sessionID, text: "没有联网配置" })

  expect(prompts[0]).not.toContain("web_search")
  expect(prompts[0]).not.toContain("web_fetch")
  expect(runtime.web).toBeUndefined()
  await runtime.close()
})

test("Session Web binding participates in Permission and ToolPort execution", async () => {
  const prompts: string[][] = []
  const calls: string[] = []
  const searchProvider: NexumWebSearchProvider = {
    id: "test-search",
    async search(input) {
      calls.push(input.query)
      return { providerID: "test-search", query: input.query, sources: [], truncated: false }
    },
  }
  const web = createNexumWebBindingRegistry({ searchProviders: [searchProvider], fetchProviders: [] })
  const persistence = createMemoryPersistence()
  const runtime = createEmbeddedRuntime({
    persistence,
    model: {
      async *prompt(input) {
        prompts.push(input.tools?.map((tool) => tool.name) ?? [])
        if (input.toolResults?.length) {
          yield { type: "completed" }
          return
        }
        yield { type: "tool-call", toolCallID: "web-call", toolName: "web_search", toolInput: { query: "nexum" } }
      },
    },
    web,
  })
  const session = await runtime.createSession({ directory: process.cwd(), web: { search: { providerID: "test-search" } } })
  let permissionAction: string | undefined
  const observePermission = runtime.permissionBroker.observe
  if (!observePermission) throw new Error("测试需要 Permission Broker observe 能力")
  const stopObserving = observePermission(async (request) => {
    if (request.action !== "external_directory") return
    permissionAction = request.action
    await runtime.permissionBroker.reply({ sessionID: session.sessionID, requestID: request.id, decision: "allow_once" })
  })
  try {
    await runtime.codingLoop.run({ sessionID: session.sessionID, text: "搜索 Nexum" })
  } finally {
    stopObserving()
  }

  expect(prompts[0]).toContain("web_search")
  expect(permissionAction).toBe("external_directory")
  expect(calls).toEqual(["nexum"])
  await runtime.close()
})

test("Web bindings are isolated and cleared when a Session is deleted", async () => {
  const web = createNexumWebBindingRegistry({
    searchProviders: [{ id: "test-search", async search(input) { return { providerID: "test-search", query: input.query, sources: [], truncated: false } } }],
    fetchProviders: [],
  })
  const runtime = createEmbeddedRuntime({ web })
  const sessionA = await runtime.createSession({ directory: process.cwd(), web: { search: { providerID: "test-search" } } })
  const sessionB = await runtime.sessionService.create({ directory: process.cwd() })

  await expect(runtime.web?.port.execute({ sessionID: sessionB.sessionID, toolName: "web_search", action: "web.search", resource: "b", input: { query: "b" } })).resolves.toMatchObject({ ok: false })
  expect(runtime.web?.bindingFor(sessionA.sessionID)).toBeDefined()
  await runtime.sessionService.delete(sessionA.sessionID)
  expect(runtime.web?.bindingFor(sessionA.sessionID)).toBeUndefined()
  await runtime.close()
})
