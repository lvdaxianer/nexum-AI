import { expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumSessionService } from "@nexum/core"
import { createInMemorySessionSkillBindingStore } from "@nexum/persistence"
import { createInMemorySessionStore } from "@nexum/persistence-memory"
import { createNexumSessionSkillRuntime, createNexumToolRegistry, createNexumSkillRegistry } from "../src/index.ts"

test("skill_registry Tool manages Session Skills through the controlled runtime", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-tool-"))
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-tool-source-"))
  const source = join(sourceRoot, "review")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: review source\n---\nReview")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp" })
  const registry = createNexumSkillRegistry({ skillRoot: root })
  const sessionSkills = createNexumSessionSkillRuntime({
    registry,
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry, sessionSkillRuntime: sessionSkills })

  const added = await tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input: { operation: "add", scope: "session", name: "review", path: source },
  })

  expect(added.ok).toBe(true)
  expect(await registry.list()).toEqual([])
  expect(await registry.listFor?.({ namespace: "session", sessionID: session.sessionID })).toMatchObject([{ id: "review", namespace: "session" }])

  const removed = await tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input: { operation: "delete", scope: "session", name: "review" },
  })
  expect(removed.ok).toBe(true)
  expect(await registry.listFor?.({ namespace: "session", sessionID: session.sessionID })).toEqual([])
})

test("skill_registry Tool rejects Session Skill paths that are not absolute", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-relative-skill-tool-"))
  const source = join(root, ".skill-src-tmp", "review")
  await mkdir(source, { recursive: true })
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: review source\n---\nReview")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: root })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const sessionSkills = createNexumSessionSkillRuntime({
    registry,
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry, sessionSkillRuntime: sessionSkills })

  const added = await tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input: { operation: "add", scope: "session", name: "review", path: ".skill-src-tmp/review" },
  })

  expect(added.ok).toBe(false)
  expect(added.output).toContain("绝对路径")
  expect(await registry.listFor?.({ namespace: "session", sessionID: session.sessionID })).toEqual([])
})

test("skill_registry Tool requires an explicit scope for mutations", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-scope-required-skill-tool-"))
  const source = join(root, "review")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: review source\n---\nReview")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: root })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry })

  const result = await tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input: { operation: "register", name: "review", path: source },
  })

  expect(result.ok).toBe(false)
  expect(result.output).toContain("必须显式指定 scope")
  expect(await registry.list()).toEqual([])
})

test("skill_registry Tool reports a safe reason when a source is invalid", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-invalid-skill-tool-"))
  const source = join(root, "invalid")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "not frontmatter")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: root })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const sessionSkills = createNexumSessionSkillRuntime({
    registry,
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry, sessionSkillRuntime: sessionSkills })

  const result = await tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input: { operation: "add", scope: "session", name: "invalid", path: source },
  })

  expect(result.ok).toBe(false)
  expect(result.output).toContain("NEXUM_SKILL_SOURCE_INVALID")
  expect(result.output).not.toContain(source)
})

test("skill_registry Tool reports when Session Skill permission is denied", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-denied-skill-tool-"))
  const source = join(root, "review")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: review source\n---\nReview")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: root })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const sessionSkills = createNexumSessionSkillRuntime({
    registry,
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "deny" } },
  })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry, sessionSkillRuntime: sessionSkills })

  const result = await tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input: { operation: "add", scope: "session", name: "review", path: source },
  })

  expect(result.ok).toBe(false)
  expect(result.output).toContain("NEXUM_SKILL_PERMISSION_DENIED")
})

test("skill_registry Tool exposes Global registration lifecycle with name and path", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-global-skill-tool-"))
  const source = join(root, "review")
  const replacement = join(root, "review-v2")
  await mkdir(source)
  await mkdir(replacement)
  await writeFile(join(source, "SKILL.md"), "---\nname: review\ndescription: v1\n---\nReview v1")
  await writeFile(join(replacement, "SKILL.md"), "---\nname: review\ndescription: v2\n---\nReview v2")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp" })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry })
  expect(tools.definitions.find((definition) => definition.name === "skill_registry")?.description).toContain("绝对路径")

  const execute = (input: Record<string, unknown>) => tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input,
  })

  expect((await execute({ operation: "register", scope: "global", name: "review", path: source })).ok).toBe(true)
  expect(await Bun.file(join(root, "managed", ".nexum", "skills", "review", "SKILL.md")).exists()).toBe(true)
  expect((await execute({ operation: "detail", scope: "global", name: "review" })).output).toContain('"description":"v1"')
  expect((await execute({ operation: "update", scope: "global", name: "review", path: replacement })).ok).toBe(true)
  expect((await execute({ operation: "unregister", scope: "global", name: "review" })).output).toContain('"deleted":true')
  expect(await Bun.file(join(source, "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(root, "managed", ".nexum", "skills", "review", "SKILL.md")).exists()).toBe(false)
})

test("skill_registry Tool supports bounded Global and Session batch registration", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-batch-skill-tool-"))
  const first = join(root, "first")
  const second = join(root, "second")
  await mkdir(first)
  await mkdir(second)
  await writeFile(join(first, "SKILL.md"), "---\nname: first\ndescription: first\n---\nFirst")
  await writeFile(join(second, "SKILL.md"), "---\nname: second\ndescription: second\n---\nSecond")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: root })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const sessionSkills = createNexumSessionSkillRuntime({
    registry,
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })
  const tools = createNexumToolRegistry({ sessions, skillRegistry: registry, sessionSkillRuntime: sessionSkills })
  const execute = (input: Record<string, unknown>) => tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input,
  })

  const global = await execute({ operation: "register_many", scope: "global", skills: [{ name: "first", path: first }, { name: "second", path: second }] })
  const sessionResult = await execute({ operation: "add_many", scope: "session", skills: [{ name: "first" }, { name: "second" }] })

  expect(global.ok).toBe(true)
  expect(sessionResult.ok).toBe(true)
  expect(await registry.list()).toHaveLength(2)
  expect(await registry.listFor?.({ namespace: "session", sessionID: session.sessionID })).toHaveLength(2)
})

test("Session batch registration rolls back newly created Skills on failure", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-batch-rollback-"))
  const source = join(root, "first")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: first\ndescription: first\n---\nFirst")
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: root })
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed") })
  const sessionSkills = createNexumSessionSkillRuntime({
    registry,
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })
  if (!sessionSkills.addMany) throw new Error("批量 Session Skill 能力未配置")

  await expect(sessionSkills.addMany(session.sessionID, [
    { name: "first", path: source },
    { name: "missing", path: join(root, "missing") },
  ])).rejects.toThrow()

  expect(await registry.listFor?.({ namespace: "session", sessionID: session.sessionID })).toEqual([])
  expect(await Bun.file(join(root, "managed", ".nexum", "sessions", session.sessionID, "skills", "first", "SKILL.md")).exists()).toBe(false)
})

test("skill_registry Tool rejects a relative managed root", () => {
  expect(() => createNexumSkillRegistry({ skillRoot: "relative-managed-root" })).toThrow("Skill managed root 必须是绝对路径")
})
