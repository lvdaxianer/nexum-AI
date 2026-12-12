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

  const execute = (input: Record<string, unknown>) => tools.port.execute({
    sessionID: session.sessionID,
    toolName: "skill_registry",
    action: "skill_registry",
    resource: "skill_registry",
    input,
  })

  expect((await execute({ operation: "register", scope: "global", name: "review", path: source })).ok).toBe(true)
  expect((await execute({ operation: "detail", scope: "global", name: "review" })).output).toContain('"description":"v1"')
  expect((await execute({ operation: "update", scope: "global", name: "review", path: replacement })).ok).toBe(true)
  expect((await execute({ operation: "unregister", scope: "global", name: "review" })).output).toContain('"deleted":true')
  expect(await Bun.file(join(source, "SKILL.md")).exists()).toBe(true)
})
