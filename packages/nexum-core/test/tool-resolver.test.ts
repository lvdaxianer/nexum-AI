import { expect, test } from "bun:test"
import type { ModelToolDefinition, NexumToolBinding } from "../src/index.ts"
import { createNexumToolResolverChain, type NexumToolResolveContext } from "../src/tool-resolver.ts"

function context(sessionID: string, extension = ".csv"): NexumToolResolveContext {
  return {
    sessionID,
    attachments: [{
      attachmentID: `${sessionID}-attachment`,
      name: `data${extension}`,
      extension,
      mime: extension === ".csv" ? "text/csv" : "application/pdf",
      sizeBytes: 100,
      status: "ready",
    }],
  }
}

function binding(name: string): NexumToolBinding {
  const definition: ModelToolDefinition = { name, description: name, parameters: {} }
  return { definition, execute: async () => ({ ok: true, output: name }) }
}

test("Resolver Chain returns matching bindings and isolates Session context", async () => {
  const chain = createNexumToolResolverChain()
  chain.register({
    resolverID: "csv",
    resolve: (input) => input.attachments.some((attachment) => attachment.extension === ".csv") ? [binding("csv.query")] : [],
  })

  const csv = await chain.resolve(context("session-a"))
  const pdf = await chain.resolve(context("session-b", ".pdf"))

  expect(csv.definitions.map((item) => item.name)).toEqual(["csv.query"])
  expect(csv.bindings.map((item) => item.definition.name)).toEqual(["csv.query"])
  expect(pdf.definitions).toEqual([])
})

test("Resolver Chain resolves duplicate Tool names by priority and registration order", async () => {
  const chain = createNexumToolResolverChain()
  chain.register({ resolverID: "first", resolve: () => [binding("shared")] })
  chain.register({ resolverID: "higher", priority: 10, resolve: () => [binding("shared")] })
  chain.register({ resolverID: "other", resolve: () => [binding("other")] })

  const result = await chain.resolve(context("session-a"))

  expect(result.definitions.map((item) => item.name)).toEqual(["shared", "other"])
  expect(result.bindings[0]?.execute).toBeDefined()
})

test("Resolver failure does not prevent independent resolvers", async () => {
  const chain = createNexumToolResolverChain()
  chain.register({ resolverID: "broken", resolve: async () => { throw new Error("parser failed") } })
  chain.register({ resolverID: "healthy", resolve: () => [binding("healthy")] })

  const result = await chain.resolve(context("session-a"))

  expect(result.definitions.map((item) => item.name)).toEqual(["healthy"])
  expect(result.failures).toEqual([{ resolverID: "broken", errorCode: "resolver_failed" }])
})

test("Resolver Chain omits an invalid contribution without an executor", async () => {
  const chain = createNexumToolResolverChain()
  chain.register({
    resolverID: "invalid",
    resolve: () => [{ definition: { name: "invalid", description: "invalid", parameters: {} } } as NexumToolBinding],
  })

  const result = await chain.resolve(context("session-a"))

  expect(result.definitions).toEqual([])
  expect(result.failures).toEqual([{ resolverID: "invalid", errorCode: "invalid_contribution" }])
})
