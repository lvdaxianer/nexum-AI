import { expect, test } from "bun:test"
import type {
  ModelMessage,
  NexumSkillInvocationPort,
  NexumSkillRegistry,
  NexumSkillToolProvider,
  ModelPort,
} from "@nexum/core"
import { createEmbeddedRuntime, createNexumSessionSkillRuntime } from "../src/index.ts"
import { createMemoryPersistence } from "@nexum/persistence-memory"

test("embedded Runtime applies changed Skill Tools on the next model request", async () => {
  let names = ["A", "B", "C"]
  let digest = "digest-a-b-c"
  const prompts: string[][] = []
  const registry: NexumSkillRegistry = {
    async list() {
      return [{
        id: "workflow",
        name: "workflow",
        description: "test workflow",
        digest,
        fileCount: 1,
        files: ["SKILL.md"],
        status: "ready" as const,
        diagnostics: [],
        toolDeclarations: [{ providerID: "provider", names }],
      }]
    },
    async get() { return undefined },
    async register() { throw new Error("unused") },
    async refresh() {},
    async unregister() {},
    async remove() {},
  }
  const invocation: NexumSkillInvocationPort = {
    async resolve() {
      return {
        skills: [],
        systemMessages: [],
        toolDeclarations: [{ skillID: "workflow", skillDigest: digest, declarations: [{ providerID: "provider", names }] }],
      }
    },
  }
  const provider: NexumSkillToolProvider = {
    providerID: "provider",
    async load(input) {
      return input.names.map((name) => ({
        definition: { name, description: `Tool ${name}`, parameters: {} },
        async execute() { return { ok: true, output: name } },
      }))
    },
  }
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input.tools?.map((tool) => tool.name) ?? [])
      yield { type: "completed" }
    },
  }
  const runtime = createEmbeddedRuntime({ model, skillRegistry: registry, skillInvocation: invocation, skillToolProviders: [provider] })
  const session = await runtime.sessionService.create({ directory: process.cwd(), name: "tool-runtime" })

  await runtime.codingLoop.run({ sessionID: session.sessionID, text: "第一轮" })
  names = ["A", "D"]
  digest = "digest-a-d"
  await runtime.codingLoop.run({ sessionID: session.sessionID, text: "第二轮" })

  expect(prompts[0]).toEqual(expect.arrayContaining(["A", "B", "C"]))
  expect(prompts[1]).toEqual(expect.arrayContaining(["A", "D"]))
  expect(prompts[1]).not.toContain("B")
  expect(prompts[1]).not.toContain("C")
  expect(JSON.stringify(await runtime.messageStore.load(session.sessionID))).not.toContain("Tool A")
  await runtime.close()
})

test("embedded Runtime exposes Session Skill descriptions without auto-injecting instructions", async () => {
  const persistence = createMemoryPersistence()
  const registry: NexumSkillRegistry = {
    async list() {
      return [{
        id: "review",
        name: "review",
        description: "review",
        digest: "digest-review",
        fileCount: 1,
        files: ["SKILL.md"],
        status: "ready" as const,
        diagnostics: [],
        toolDeclarations: [{ providerID: "provider", names: ["review_tool"] }],
      }]
    },
    async get() {
      return {
        id: "review",
        name: "review",
        description: "review",
        digest: "digest-review",
        fileCount: 1,
        files: ["SKILL.md"],
        status: "ready" as const,
        diagnostics: [],
        toolDeclarations: [{ providerID: "provider", names: ["review_tool"] }],
        async read() { return "# Review instructions" },
      }
    },
    async register() { throw new Error("unused") },
    async refresh() {},
    async unregister() {},
    async remove() {},
  }
  const sessionSkillRuntime = createNexumSessionSkillRuntime({
    registry,
    store: persistence.sessionSkillBindingStore,
    permission: { async evaluate() { return "allow" } },
  })
  const prompts: Array<{ readonly messages: readonly ModelMessage[]; readonly tools: readonly string[] }> = []
  const runtime = createEmbeddedRuntime({
    persistence,
    skillRegistry: registry,
    sessionSkillRuntime,
    skillToolProviders: [{
      providerID: "provider",
      async load(input) {
        return input.names.map((name) => ({
          definition: { name, description: name, parameters: {} },
          async execute() { return { ok: true, output: name } },
        }))
      },
    }],
    model: {
      async *prompt(input) {
        prompts.push({ messages: input.messages ?? [], tools: input.tools?.map((tool) => tool.name) ?? [] })
        yield { type: "completed" }
      },
    },
  })
  const session = await runtime.sessionService.create({ directory: process.cwd() })
  await runtime.sessionSkillRuntime.enable(session.sessionID, "review")

  await runtime.codingLoop.run({ sessionID: session.sessionID, text: "继续审查" })

  expect(prompts[0]?.messages).toEqual(expect.arrayContaining([
    expect.objectContaining({ role: "system", sourceID: "skill:catalog", content: expect.stringContaining("review") }),
  ]))
  expect(prompts[0]?.messages).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ role: "system", sourceID: "skill:review" }),
  ]))
  expect(prompts[0]?.tools).not.toContain("review_tool")
  const history = await runtime.messageStore.load(session.sessionID)
  expect(history[0]).toMatchObject({ role: "user", content: "继续审查" })
  expect(history[0]).not.toHaveProperty("skills")
  expect(JSON.stringify(history)).not.toContain("Review instructions")
  await runtime.close()
})
