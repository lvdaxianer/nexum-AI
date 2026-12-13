import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  createNexumSkillInvocationPort,
  type NexumSkillToolProvider,
} from "@nexum/core"
import { createInMemorySessionToolBindingStore } from "@nexum/persistence"
import { createInMemorySkillMetadataStore } from "@nexum/persistence"
import { createInMemorySkillRegistrationStore } from "@nexum/persistence-memory"
import { createLocalSkillSource } from "@nexum/integrations"
import { createNexumSkillRegistry } from "../src/skill-registry.ts"
import { createNexumSessionToolRuntime } from "../src/session-tool-runtime.ts"

const declarations = [{ providerID: "dix", names: ["dx_create_dip", "dx_validate_dip"] }] as const

test("preserves Tool declarations in Registry list and get summaries", async () => {
  const registry = await createRegistryWithSkill("workflow", declarations)

  const [summary] = await registry.list()
  const skill = await registry.get("workflow")

  expect(summary?.toolDeclarations).toEqual(declarations)
  expect(skill?.toolDeclarations).toEqual(declarations)
})

test("keeps Skills without Tool declarations compatible", async () => {
  const registry = await createRegistryWithSkill("plain-skill")

  const [summary] = await registry.list()
  const skill = await registry.get("plain-skill")

  expect(summary?.toolDeclarations).toBeUndefined()
  expect(skill?.toolDeclarations).toBeUndefined()
})

test("does not expose mutable Tool declaration arrays", async () => {
  const registry = await createRegistryWithSkill("workflow", declarations)
  const [summary] = await registry.list()

  ;(summary?.toolDeclarations?.[0]?.names as string[]).push("mutated")

  await expect(registry.get("workflow")).resolves.toMatchObject({ toolDeclarations: declarations })
})

test("resolves a workflow Provider from declarations returned by the Registry", async () => {
  const registry = await createRegistryWithSkill("workflow", [{ providerID: "dix", names: ["dx_create_dip"] }])
  const invocation = createNexumSkillInvocationPort({
    registry,
    permission: { async evaluate() { return "allow" } },
  })
  const calls: string[] = []
  const provider: NexumSkillToolProvider = {
    providerID: "dix",
    async load(input) {
      calls.push(`${input.skillID}:${input.names.join(",")}`)
      return input.names.map((name) => ({
        definition: { name, description: name, parameters: {} },
        async execute() { return { ok: true, output: name } },
      }))
    },
  }
  const runtime = createNexumSessionToolRuntime({
    registry,
    store: createInMemorySessionToolBindingStore(),
    providers: [provider],
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })

  const prompt = await invocation.resolve({
    sessionID: "session-workflow",
    text: "@workflow",
    skills: [{ id: "workflow", name: "workflow", mention: { start: 0, end: 9, text: "@workflow" } }],
  })
  const catalog = await runtime.resolveCatalog({
    sessionID: "session-workflow",
    globalDefinitions: [],
    activations: prompt.toolDeclarations,
  })

  expect(calls).toEqual(["workflow:dx_create_dip"])
  expect(catalog.definitions.map((definition) => definition.name)).toEqual(["dx_create_dip"])
})

test("isolates Session Skill registration under the managed root", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-managed-skills-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-session-skill-source-"))
  const source = join(sourceRoot, "review")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: session review\n---\nReview")
  const registry = createNexumSkillRegistry({ skillRoot: root })

  await registry.registerFor?.({ namespace: "session", sessionID: "session-a" }, source)

  expect(await registry.listFor?.({ namespace: "session", sessionID: "session-a" })).toMatchObject([{ id: "review", sessionID: "session-a" }])
  expect(await registry.listFor?.({ namespace: "session", sessionID: "session-b" })).toEqual([])
  expect(await registry.list()).toEqual([])
})

test("rolls back a Global batch when a later source is invalid", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-global-batch-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-global-batch-source-"))
  const first = join(sourceRoot, "first")
  await mkdir(first)
  await writeFile(join(first, "SKILL.md"), "---\nname: first\ndescription: first\n---\nFirst")
  const registry = createNexumSkillRegistry({ skillRoot: root })
  if (!registry.registerMany) throw new Error("批量注册能力未配置")

  await expect(registry.registerMany([
    { name: "first", path: first },
    { name: "missing", path: join(sourceRoot, "missing") },
  ])).rejects.toThrow()

  expect(await registry.list()).toEqual([])
  expect(await Bun.file(join(root, ".nexum", "skills", "first", "SKILL.md")).exists()).toBe(false)
})

test("does not delete a Session Skill directory when metadata removal fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-remove-consistency-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-session-remove-source-"))
  const sourceDirectory = join(sourceRoot, "review")
  await mkdir(sourceDirectory)
  await writeFile(join(sourceDirectory, "SKILL.md"), "---\nname: review\ndescription: review\n---\nReview")
  const managedRoot = join(root, "managed")
  const baseMetadataStore = createInMemorySkillMetadataStore()
  const metadataStore = {
    ...baseMetadataStore,
    remove: async () => { throw new Error("metadata write failed") },
  }
  const registry = createNexumSkillRegistry({ skillRoot: managedRoot, metadataStore })
  const owner = { namespace: "session" as const, sessionID: "session-remove" }

  await registry.registerFor?.(owner, { name: "review", path: sourceDirectory })
  await expect(registry.removeFor?.(owner, "review")).rejects.toThrow("metadata write failed")

  expect(await Bun.file(join(managedRoot, ".nexum", "sessions", owner.sessionID, "skills", "review", "SKILL.md")).exists()).toBe(true)
  expect(await baseMetadataStore.list(owner)).toHaveLength(1)
  await rm(root, { recursive: true, force: true })
  await rm(sourceRoot, { recursive: true, force: true })
})

test("cleans stale Session Skill metadata after the managed directory is removed externally", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-refresh-source-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-session-refresh-input-"))
  const sourceDirectory = join(sourceRoot, "review")
  await mkdir(sourceDirectory)
  await writeFile(join(sourceDirectory, "SKILL.md"), "---\nname: review\ndescription: review\n---\nReview")
  const registry = createNexumSkillRegistry({ skillRoot: root })
  const owner = { namespace: "session" as const, sessionID: "session-refresh" }

  await registry.registerFor?.(owner, { name: "review", path: sourceDirectory })
  await rm(join(root, ".nexum", "sessions", owner.sessionID, "skills", "review"), { recursive: true, force: true })
  await registry.refreshFor?.(owner)

  expect(await registry.listFor?.(owner)).toEqual([])
  await rm(root, { recursive: true, force: true })
  await rm(sourceRoot, { recursive: true, force: true })
})

test("does not return an invalid Session Skill package after its directory is removed", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-get-stale-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-session-get-input-"))
  const sourceDirectory = join(sourceRoot, "review")
  await mkdir(sourceDirectory)
  await writeFile(join(sourceDirectory, "SKILL.md"), "---\nname: review\ndescription: review\n---\nReview")
  const registry = createNexumSkillRegistry({ skillRoot: root })
  const owner = { namespace: "session" as const, sessionID: "session-get-stale" }

  await registry.registerFor?.(owner, { name: "review", path: sourceDirectory })
  await rm(join(root, ".nexum", "sessions", owner.sessionID, "skills", "review"), { recursive: true, force: true })

  await expect(registry.getFor?.(owner, "review")).resolves.toBeUndefined()
  await rm(root, { recursive: true, force: true })
  await rm(sourceRoot, { recursive: true, force: true })
})

test("copies Session Skill sources into an independent target Session", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-managed-fork-skills-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-fork-skill-source-"))
  const source = join(sourceRoot, "review")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: fork review\n---\nReview")
  const registry = createNexumSkillRegistry({ skillRoot: root })

  await registry.registerFor?.({ namespace: "session", sessionID: "session-a" }, source)
  await registry.copySession?.("session-a", "session-b")

  expect(await registry.listFor?.({ namespace: "session", sessionID: "session-b" })).toMatchObject([{ id: "review", sessionID: "session-b" }])
  await registry.removeFor?.({ namespace: "session", sessionID: "session-a" }, "review")
  expect(await registry.listFor?.({ namespace: "session", sessionID: "session-b" })).toHaveLength(1)
})

test("updates a registered Global Skill without leaving the old source registered", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-global-update-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-global-update-source-"))
  const first = join(sourceRoot, "first")
  const second = join(sourceRoot, "second")
  await mkdir(first)
  await mkdir(second)
  await writeFile(join(first, "SKILL.md"), "---\nname: review\ndescription: first\n---\nFirst")
  await writeFile(join(second, "SKILL.md"), "---\nname: review\ndescription: second\n---\nSecond")
  const registry = createNexumSkillRegistry({ skillRoot: root })

  await registry.register(first)
  await registry.update?.("review", second)

  expect(await registry.get("review")).toMatchObject({ description: "second" })
  expect(await registry.list()).toHaveLength(1)
})

test("restores Global summaries from metadata without scanning until activation", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-metadata-restart-"))
  const sourceRoot = join(root, "restart-skill")
  await mkdir(sourceRoot)
  await writeFile(join(sourceRoot, "SKILL.md"), "---\nname: restart-skill\ndescription: restart\n---\nRestart")
  const registrationStore = createInMemorySkillRegistrationStore()
  const metadataStore = createInMemorySkillMetadataStore()
  let scans = 0
  const managedRoot = join(root, "managed")
  const baseSource = createLocalSkillSource({ skillRoot: managedRoot })
  const source = { ...baseSource, scan: async (registration: Parameters<typeof baseSource.scan>[0]) => { scans += 1; return baseSource.scan(registration) } }
  const first = createNexumSkillRegistry({ source, registrationStore, metadataStore })
  await first.register(sourceRoot)
  const scansAfterRegistration = scans
  const second = createNexumSkillRegistry({ source, registrationStore, metadataStore })

  await expect(second.list()).resolves.toMatchObject([{ id: "restart-skill", description: "restart" }])
  expect(scans).toBe(scansAfterRegistration)
  const packageValue = await second.get("restart-skill")
  await packageValue?.read("SKILL.md")
  expect(scans).toBe(scansAfterRegistration + 1)
})

async function createRegistryWithSkill(
  id: string,
  skillDeclarations: readonly { readonly providerID: string; readonly names: readonly string[] }[] = [],
) {
  const root = await mkdtemp(join(tmpdir(), "nexum-application-skill-registry-"))
  const skillRoot = join(root, id)
  await mkdir(skillRoot)
  const tools = skillDeclarations.length === 0
    ? ""
    : `tools:\n${skillDeclarations.map((declaration) => `  - provider: ${declaration.providerID}\n    names:\n${declaration.names.map((name) => `      - ${name}`).join("\n")}`).join("\n")}\n`
  await writeFile(join(skillRoot, "SKILL.md"), `---\nname: ${id}\ndescription: test workflow\n${tools}---\n`)
  const managedRoot = await mkdtemp(join(tmpdir(), "nexum-application-managed-skill-"))
  return createNexumSkillRegistry({ builtins: [{ name: id, path: skillRoot }], skillRoot: managedRoot })
}
