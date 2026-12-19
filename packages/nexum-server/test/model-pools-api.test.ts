import { afterEach, expect, test } from "bun:test"
import { createEmbeddedRuntime } from "@nexum/application"
import type { ModelPort, NexumModelDefinition } from "@nexum/core"
import { startNexumServer } from "../src/index.ts"

const servers: Array<{ stop: () => Promise<void> }> = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop()))
})

const llmOne = definition("llm-one", "llm", ["text", "streaming"], ["text"])
const llmTwo = definition("llm-two", "llm", ["text", "streaming"], ["text"])
const vision = definition("vision-one", "multimodal", ["text", "vision", "streaming"], ["text", "image"])

function definition(
  id: string,
  kind: NexumModelDefinition["kind"],
  capabilities: NexumModelDefinition["capabilities"],
  inputModalities: NexumModelDefinition["inputModalities"],
): NexumModelDefinition {
  return {
    id,
    adapterID: "test-adapter",
    presetID: "test-preset",
    kind,
    modelType: kind === "multimodal" ? "multimodal-generation" : "text-generation",
    inputModalities,
    outputModalities: ["text"],
    capabilities,
    protocol: "chat-completions",
    baseUrl: `https://models.example.com/${id}`,
    model: id,
    credentialConfigured: true,
  }
}

function binding(definition: NexumModelDefinition) {
  const model: ModelPort = {
    async *prompt() {
      yield { type: "completed" }
    },
  }
  return { modelID: definition.id, definition, createModelPort: () => model }
}

test("publishes role-specific model pools and updates Session bindings atomically", async () => {
  const runtime = createEmbeddedRuntime({
    modelPools: {
      llm: [binding(llmOne), binding(llmTwo), binding(vision)],
      multimodal: [binding(vision)],
      defaults: { llm: llmOne.id, multimodal: vision.id },
    },
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const catalog = await fetch(new URL("/api/nexum/providers", server.url)).then((response) => response.json()) as {
    data: { modelPools: { llm: Array<{ id: string; roles: string[] }>; multimodal: Array<{ id: string; roles: string[] }> } }
  }
  expect(catalog.data.modelPools.llm.map((model) => model.id)).toContain(llmOne.id)
  expect(catalog.data.modelPools.multimodal).toEqual([expect.objectContaining({ id: vision.id, roles: ["llm", "multimodal"] })])
  expect(JSON.stringify(catalog)).not.toContain("test-secret")

  const created = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: "/tmp" }),
  }).then((response) => response.json()) as { data: { id: string; modelBindings: { llm: { modelID: string }; multimodal: { modelID: string } } } }
  expect(created.data.modelBindings).toMatchObject({ llm: { modelID: llmOne.id }, multimodal: { modelID: vision.id } })

  const changedResponse = await fetch(new URL(`/api/nexum/session/${created.data.id}/models`, server.url), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ llm: llmTwo.id, multimodal: null }),
  })
  const changed = await changedResponse.json() as { data: { modelBindings: { llm: { modelID: string }; multimodal?: unknown } } }
  expect(changedResponse.status).toBe(200)
  expect(changed.data.modelBindings).toMatchObject({ llm: { modelID: llmTwo.id } })
  expect(changed.data.modelBindings.multimodal).toBeUndefined()
  expect(runtime.eventHub.lastSequence(created.data.id)).toBe(1)
})

test("keeps the legacy single-model PUT alias and rejects updates while running", async () => {
  const runtime = createEmbeddedRuntime({
    modelPools: {
      llm: [binding(llmOne), binding(llmTwo)],
      defaults: { llm: llmOne.id },
    },
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  const created = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: "/tmp" }),
  }).then(async (response) => {
    expect(response.status).toBe(200)
    return response.json()
  }) as { data: { id: string } }
  expect(await runtime.sessionService.get(created.data.id)).toBeDefined()

  const legacy = await fetch(new URL(`/api/nexum/session/${created.data.id}/model`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ modelID: llmTwo.id }),
  })
  expect(legacy.status).toBe(200)
  const legacyBody = await legacy.json() as { data: { modelBindings: { llm: { modelID: string } } } }
  expect(legacyBody.data.modelBindings.llm.modelID).toBe(llmTwo.id)

  await runtime.sessionService.setStatus(created.data.id, "running")
  const conflict = await fetch(new URL(`/api/nexum/session/${created.data.id}/models`, server.url), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ llm: llmOne.id }),
  })
  expect(conflict.status).toBe(409)
})
