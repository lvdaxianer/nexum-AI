import { expect, test } from "bun:test"
import {
  createNexumModelAdapterRegistry,
  createNexumModelProtocolRegistry,
  type ModelPort,
  type NexumModelAdapter,
  type NexumModelPreset,
  type NexumModelProtocol,
} from "../src/index.ts"

function model(): ModelPort {
  return {
    async *prompt() {
      yield { type: "completed" }
    },
  }
}

function protocol(id: string): NexumModelProtocol {
  return {
    id,
    createModelPort: () => model(),
  }
}

function adapter(id: string, protocols: readonly string[], presets: readonly NexumModelPreset[] = []): NexumModelAdapter {
  return {
    id,
    protocols,
    presets,
    createModelPort: () => model(),
  }
}

function preset(adapterID: string, id = `${adapterID}-default`): NexumModelPreset {
  return {
    id,
    adapterID,
    protocol: "chat-completions",
    baseUrl: "https://example.test/v1",
    model: "example-model",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming"],
    credentialRequired: true,
  }
}

test("resolves a custom adapter that reuses an existing protocol", () => {
  const chat = protocol("chat-completions")
  const custom = adapter("custom", [chat.id], [preset("custom")])
  const registry = createNexumModelAdapterRegistry({
    protocolRegistry: createNexumModelProtocolRegistry({ protocols: [chat] }),
    adapters: [custom],
  })

  expect(registry.resolveFor(custom.presets[0])).toEqual({ adapter: custom, protocol: chat })
  expect(registry.resolve("custom").presets[0]).toEqual(custom.presets[0])
  expect(registry.list()).toEqual(["custom"])
})

test("rejects unknown adapters and protocol mismatches without fallback", () => {
  const chat = protocol("chat-completions")
  const custom = adapter("custom", [chat.id], [preset("custom")])
  const registry = createNexumModelAdapterRegistry({
    protocolRegistry: createNexumModelProtocolRegistry({ protocols: [chat] }),
    adapters: [custom],
  })

  expect(() => registry.resolve("missing")).toThrow(expect.objectContaining({ code: "unknown_adapter" }))
  expect(() => registry.resolveFor({ ...custom.presets[0], adapterID: "missing" })).toThrow(
    expect.objectContaining({ code: "unknown_adapter" }),
  )
  expect(() => registry.resolveFor({ ...custom.presets[0], protocol: "messages" })).toThrow(
    expect.objectContaining({ code: "protocol_mismatch" }),
  )
})

test("rejects invalid and duplicate adapter identities", () => {
  const chat = protocol("chat-completions")
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [chat] })
  expect(() => createNexumModelAdapterRegistry({ protocolRegistry, adapters: [adapter(" ", [chat.id])] })).toThrow(
    expect.objectContaining({ code: "invalid_adapter" }),
  )
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("custom", [chat.id]), adapter("custom", [chat.id])],
    }),
  ).toThrow(
    expect.objectContaining({ code: "duplicate_adapter" }),
  )
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [null as unknown as NexumModelAdapter],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_adapter" }))

  const invalidPort = { ...adapter("invalid-port", [chat.id]), createModelPort: undefined } as unknown as NexumModelAdapter
  expect(() => createNexumModelAdapterRegistry({ protocolRegistry, adapters: [invalidPort] })).toThrow(
    expect.objectContaining({ code: "invalid_adapter" }),
  )
})

test("keeps preset metadata safe and isolated when overridden", () => {
  const builtIn = preset("official")
  const registry = createNexumModelAdapterRegistry({
    protocolRegistry: createNexumModelProtocolRegistry({ protocols: [protocol(builtIn.protocol)] }),
    adapters: [adapter("official", [builtIn.protocol], [builtIn])],
  })
  const override = { ...registry.resolve("official").presets[0], model: "user-model" }

  expect(builtIn.model).toBe("example-model")
  expect(override.model).toBe("user-model")
  expect("credential" in builtIn).toBe(false)
  expect("apiKey" in builtIn).toBe(false)
  expect("authorization" in builtIn).toBe(false)
  expect(builtIn.credentialRequired).toBe(true)
})

test("rejects a preset that contains an authorization-shaped field", () => {
  const chat = protocol("chat-completions")
  const unsafe = { ...preset("official"), Authorization: "secret" } as NexumModelPreset

  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry: createNexumModelProtocolRegistry({ protocols: [chat] }),
      adapters: [adapter("official", [chat.id], [unsafe])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
})

test("rejects invalid preset boundaries without exposing credentials", () => {
  const chat = protocol("chat-completions")
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [chat] })
  const official = adapter("official", [chat.id])

  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [{ ...official, presets: [null as unknown as NexumModelPreset] }],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...preset("official"), baseUrl: "https://user:secret@example.test" }])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...preset("official"), baseUrl: "https://example.test?api_key=secret" }])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...preset("official"), baseUrl: "https://example.test#access_token=secret" }])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [official],
    }).resolveFor(null as unknown as NexumModelPreset),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
})

test("rejects unsupported modality and capability values", () => {
  const chat = protocol("chat-completions")
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [chat] })
  const invalid = preset("official")

  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...invalid, inputModalities: ["video"] } as unknown as NexumModelPreset])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...invalid, capabilities: ["not-a-capability"] } as unknown as NexumModelPreset])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
})

test("rejects invalid context capacity metadata", () => {
  const chat = protocol("chat-completions")
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [chat] })
  const invalidContextWindow = { ...preset("official"), contextWindow: 0 }
  const invalidOutputLimit = { ...preset("official"), maxOutputTokens: Number.POSITIVE_INFINITY }

  expect(() => createNexumModelAdapterRegistry({
    protocolRegistry,
    adapters: [adapter("official", [chat.id], [invalidContextWindow])],
  })).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() => createNexumModelAdapterRegistry({
    protocolRegistry,
    adapters: [adapter("official", [chat.id], [invalidOutputLimit])],
  })).toThrow(expect.objectContaining({ code: "invalid_preset" }))
})

test("rejects non-integer and over-window capacity metadata", () => {
  const chat = protocol("chat-completions")
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [chat] })

  expect(() => createNexumModelAdapterRegistry({
    protocolRegistry,
    adapters: [adapter("official", [chat.id], [{ ...preset("official"), contextWindow: 16_000.5 }])],
  })).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() => createNexumModelAdapterRegistry({
    protocolRegistry,
    adapters: [adapter("official", [chat.id], [{ ...preset("official"), contextWindow: 16_000, maxOutputTokens: 16_001 }])],
  })).toThrow(expect.objectContaining({ code: "invalid_preset" }))
})

test("rejects sensitive field suffixes", () => {
  const chat = protocol("chat-completions")
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [chat] })

  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...preset("official"), apiKeyValue: "secret" } as unknown as NexumModelPreset])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
  expect(() =>
    createNexumModelAdapterRegistry({
      protocolRegistry,
      adapters: [adapter("official", [chat.id], [{ ...preset("official"), accessToken: "secret" } as unknown as NexumModelPreset])],
    }),
  ).toThrow(expect.objectContaining({ code: "invalid_preset" }))
})
