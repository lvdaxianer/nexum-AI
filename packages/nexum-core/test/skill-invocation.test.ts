import { expect, test } from "bun:test"
import {
  createNexumSkillInvocationPort,
  type EventSink,
  type NexumSkillRegistry,
  type NexumSkillToolDeclaration,
  type ModelPort,
  type PermissionPort,
  type ToolPort,
} from "../src/index.ts"
import { createNexumCodingLoop, createNexumPermissionBroker, createNexumSessionService, withoutLanguageProfile } from "./test-ports.ts"

function registryFor(
  ids: readonly string[],
  toolDeclarations: readonly NexumSkillToolDeclaration[] = [],
  statuses: ReadonlyMap<string, "ready" | "invalid" | "conflict"> = new Map(),
): NexumSkillRegistry {
  const packages = new Map(
    ids.map((id) => [
      id,
      {
        id,
        name: id === "example-skill" ? "Example Skill" : id,
        description: "test skill",
        version: "0.1.0",
        digest: `digest-${id}`,
        fileCount: 1,
        files: ["SKILL.md"],
        status: statuses.get(id) ?? "ready",
        diagnostics: [],
        ...(toolDeclarations.length > 0 ? { toolDeclarations } : {}),
        read: async (relativePath: string) => {
          expect(relativePath).toBe("SKILL.md")
          return `# ${id}\n\nSkill instructions for ${id}`
        },
      },
    ]),
  )
  return {
    async register() {
      return [...packages.values()][0]!
    },
    async refresh() {},
    async list() {
      return [...packages.values()]
    },
    async get(id) {
      return packages.get(id)
    },
    async unregister() {},
    async remove() {},
  }
}

function scopedRegistryFor(onRead: () => void = () => {}): NexumSkillRegistry {
  const global = {
    id: "review",
    name: "Global Review",
    description: "global test skill",
    version: "0.1.0",
    digest: "digest-global-review",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    namespace: "global" as const,
    read: async (relativePath: string) => {
      onRead()
      expect(relativePath).toBe("SKILL.md")
      return "# Global Review"
    },
  }
  const session = {
    ...global,
    name: "Session Review",
    digest: "digest-session-review",
    namespace: "session" as const,
    sessionID: "session-1",
    read: async (relativePath: string) => {
      onRead()
      expect(relativePath).toBe("SKILL.md")
      return "# Session Review"
    },
  }
  return {
    async register() {
      return global
    },
    async refresh() {},
    async list() {
      return [global]
    },
    async get(id) {
      return id === global.id ? global : undefined
    },
    async listFor(owner) {
      return owner.namespace === "session" && owner.sessionID === "session-1" ? [session] : []
    },
    async getFor(owner, id) {
      return owner.namespace === "session" && owner.sessionID === "session-1" && id === session.id ? session : undefined
    },
    async unregister() {},
    async remove() {},
  }
}

test("activates selected Skills, preserves mention range, injects SKILL.md, and deduplicates", async () => {
  const requests: Array<{ action: string; resource: string }> = []
  const permission: PermissionPort = {
    async evaluate(request) {
      requests.push({ action: request.action, resource: request.resource })
      return "allow"
    },
  }
  const invocation = createNexumSkillInvocationPort({
    registry: registryFor(["example-skill"]),
    permission,
  })

  const text = "请执行 @example-skill 再执行 @example-skill"
  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text,
    skills: [
      { id: "example-skill", name: "Example Skill", mention: { start: 4, end: 18, text: "@example-skill" } },
      { id: "example-skill", name: "Example Skill", mention: { start: 24, end: 38, text: "@example-skill" } },
    ],
  })

  expect(prompt.skills).toHaveLength(1)
  expect(prompt.skills[0]).toMatchObject({
    id: "example-skill",
    name: "Example Skill",
    mention: { start: 4, end: 18, text: "@example-skill" },
  })
  expect(prompt.systemMessages.find((message) => message.sourceID === "skill:example-skill")).toMatchObject({
    role: "system",
    sourceID: "skill:example-skill",
  })
  expect(prompt.systemMessages.find((message) => message.sourceID === "skill:example-skill")?.content).toContain("Skill instructions for example-skill")
  expect(requests).toEqual([{ action: "skill.use", resource: "example-skill" }])
})

test("resolves explicit Skill references by namespace when IDs collide", async () => {
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const invocation = createNexumSkillInvocationPort({ registry: scopedRegistryFor(), permission })

  const globalPrompt = await invocation.resolve({
    sessionID: "session-1",
    text: "执行 @review",
    skills: [{ id: "review", name: "Global Review", namespace: "global", mention: { start: 3, end: 10, text: "@review" } }],
  })
  const sessionPrompt = await invocation.resolve({
    sessionID: "session-1",
    text: "执行 @review",
    skills: [{ id: "review", name: "Session Review", namespace: "session", mention: { start: 3, end: 10, text: "@review" } }],
  })

  expect(globalPrompt.skills).toMatchObject([{ digest: "digest-global-review", text: "# Global Review" }])
  expect(sessionPrompt.skills).toMatchObject([{ digest: "digest-session-review", text: "# Session Review" }])
})

test("does not activate a Skill when the text only explains the literal @skill", async () => {
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const invocation = createNexumSkillInvocationPort({ registry: registryFor(["known-skill"]), permission })

  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text: "这里的 @known-skill 只是说明文字",
    skills: [],
  })

  expect(prompt.skills).toEqual([])
  expect(prompt.systemMessages).toHaveLength(1)
  expect(prompt.systemMessages[0]).toMatchObject({ role: "system", sourceID: "skill:catalog" })
  expect(prompt.systemMessages[0]?.content).toContain("known-skill")
})

test("exposes enabled Session Skill descriptions without activating instructions", async () => {
  let reads = 0
  const requests: string[] = []
  const permission: PermissionPort = {
    async evaluate(request) {
      requests.push(request.resource)
      return "allow"
    },
  }
  const invocation = createNexumSkillInvocationPort({ registry: scopedRegistryFor(() => { reads += 1 }), permission })

  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text: "继续上次工作",
    sessionSkills: [{ sessionID: "session-1", skillID: "review", skillDigest: "digest-session-review", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" }],
  })

  expect(prompt.skills).toEqual([])
  expect(prompt.systemMessages).toHaveLength(1)
  expect(prompt.systemMessages[0]).toMatchObject({ role: "system", sourceID: "skill:catalog" })
  expect(prompt.systemMessages[0]?.content).toContain("Session Review")
  expect(reads).toBe(0)
  expect(requests).toEqual([])
})

test("builds a scoped catalog with Global entries and Session precedence", async () => {
  const global = {
    id: "commit",
    name: "Commit",
    description: "commit changes",
    digest: "digest-commit",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    namespace: "global" as const,
  }
  const globalReview = { ...global, id: "review", name: "Global Review", description: "review changes globally", digest: "digest-global-review" }
  const session = {
    id: "review",
    name: "Session Review",
    description: "review changes in this session",
    digest: "digest-session-review",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    namespace: "session" as const,
    sessionID: "session-1",
  }
  const otherSession = { ...session, name: "Other Review", sessionID: "session-2" }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const invocation = createNexumSkillInvocationPort({
    registry: {
      async register() { return global },
      async refresh() {},
      async list() { return [global, globalReview] },
      async get() { return undefined },
      async listFor(owner) { return owner.namespace === "session" && owner.sessionID === "session-1" ? [session] : [otherSession] },
      async unregister() {},
      async remove() {},
    },
    permission,
  })

  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text: "继续工作",
    sessionSkills: [{ sessionID: "session-1", skillID: "review", skillDigest: session.digest, status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" }],
  })

  expect(prompt.systemMessages[0]?.content).toBe(`<skill_catalog>\n${JSON.stringify([
    { id: "commit", name: "Commit", description: "commit changes", namespace: "global" },
    { id: "review", name: "Session Review", description: "review changes in this session", namespace: "session" },
  ])}\n</skill_catalog>`)
  expect(prompt.systemMessages[0]?.content).not.toContain("Other Review")
  expect(prompt.skills).toEqual([])
})

test("explicit Skill metadata wins when an enabled Session Skill repeats it", async () => {
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const invocation = createNexumSkillInvocationPort({ registry: registryFor(["known-skill", "session-skill"]), permission })

  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text: "执行 @known-skill",
    skills: [{ id: "known-skill", name: "known-skill", mention: { start: 3, end: 14, text: "@known-skill" } }],
    sessionSkills: [
      { sessionID: "session-1", skillID: "known-skill", skillDigest: "digest-known-skill", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" },
      { sessionID: "session-1", skillID: "session-skill", skillDigest: "digest-session-skill", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" },
    ],
  })

  expect(prompt.skills).toHaveLength(1)
  expect(prompt.skills[0]).toMatchObject({ id: "known-skill", source: "explicit", mention: { start: 3, end: 14, text: "@known-skill" } })
  expect(prompt.systemMessages.some((message) => message.sourceID === "skill:catalog")).toBe(true)
})

test("skips missing and unavailable Session Skills without failing the prompt", async () => {
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const invocation = createNexumSkillInvocationPort({
    registry: registryFor(["unavailable-skill", "invalid-enabled"], [], new Map([["unavailable-skill", "invalid"], ["invalid-enabled", "invalid"]])),
    permission,
  })

  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text: "继续工作",
    sessionSkills: [
      { sessionID: "session-1", skillID: "missing-skill", skillDigest: "missing", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" },
      { sessionID: "session-1", skillID: "unavailable-skill", skillDigest: "invalid", status: "unavailable", updatedAt: "2026-12-05T00:00:00.000Z" },
      { sessionID: "session-1", skillID: "invalid-enabled", skillDigest: "invalid", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" },
    ],
  })

  expect(prompt.skills).toEqual([])
  expect(prompt.systemMessages).toEqual([])
})

test("returns Skill Tool declarations with digest without loading a Provider", async () => {
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const declarations = [{ providerID: "dix", names: ["dx_create_dip", "dx_validate_dip"] }]
  const invocation = createNexumSkillInvocationPort({ registry: registryFor(["known-skill"], declarations), permission })

  const prompt = await invocation.resolve({
    sessionID: "session-1",
    text: "执行 @known-skill",
    skills: [{ id: "known-skill", name: "known-skill", mention: { start: 3, end: 14, text: "@known-skill" } }],
  })

  expect(prompt.skills[0]).toMatchObject({ id: "known-skill", digest: "digest-known-skill", toolDeclarations: declarations })
  expect(prompt.toolDeclarations).toEqual([{
    skillID: "known-skill",
    skillDigest: "digest-known-skill",
    declarations,
  }])
})

test("returns stable not-found and permission-denied invocation errors", async () => {
  const permission: PermissionPort = { async evaluate() { return "deny" } }
  const invocation = createNexumSkillInvocationPort({ registry: registryFor(["known-skill"]), permission })

  await expect(invocation.resolve({ sessionID: "session-1", text: "@missing-skill", skills: [{ id: "missing-skill", name: "missing-skill", mention: { start: 0, end: 13, text: "@missing-skill" } }] })).rejects.toMatchObject({
    code: "skill_not_found",
    skillID: "missing-skill",
  })
  await expect(invocation.resolve({ sessionID: "session-1", text: "@known-skill", skills: [{ id: "known-skill", name: "known-skill", mention: { start: 0, end: 11, text: "@known-skill" } }] })).rejects.toMatchObject({
    code: "skill_permission_denied",
    skillID: "known-skill",
  })
})

test("normalizes a Skill read race into skill_not_ready", async () => {
  const unreadable = {
    id: "race-skill",
    name: "race-skill",
    description: "race skill",
    digest: "digest-race-skill",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    read: async () => { throw new Error("Skill 文件不存在") },
  }
  const invocation = createNexumSkillInvocationPort({
    registry: {
      async register() { return unreadable },
      async refresh() {},
      async list() { return [unreadable] },
      async get() { return unreadable },
      async unregister() {},
      async remove() {},
    },
    permission: { async evaluate() { return "allow" } },
  })
  const error = await invocation.resolve({
    sessionID: "session-1",
    text: "执行 @race-skill",
    skills: [{ id: "race-skill", name: "race-skill", mention: { start: 3, end: 14, text: "@race-skill" } }],
  }).then(() => undefined, (value) => value)

  expect(error).toMatchObject({ code: "skill_not_ready", skillID: "race-skill" })
  expect(error.message).not.toContain("Skill 文件不存在")
})

test("attaches Skill system message before the user message and publishes activation", async () => {
  const directory = process.cwd()
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const events: string[] = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "unused" } } }
  const permission: PermissionPort = { async evaluate() { return "allow" } }
  const eventSink: EventSink = { async publish(event) { events.push(event.type) } }
  const skills = createNexumSkillInvocationPort({ registry: registryFor(["known-skill"]), permission })

  await createNexumCodingLoop({ model, tool, permission, sessions, events: eventSink, skills }).run({
    sessionID: session.sessionID,
    text: "执行 @known-skill",
    skills: [{ id: "known-skill", name: "known-skill", mention: { start: 3, end: 14, text: "@known-skill" } }],
  })

  expect(withoutLanguageProfile(prompts[0]?.messages ?? []).filter((message) => message.role === "system")).toEqual([
    expect.objectContaining({ role: "system", sourceID: "skill:catalog" }),
    expect.objectContaining({ role: "system", sourceID: "skill:known-skill" }),
  ])
  expect(withoutLanguageProfile(prompts[0]?.messages ?? []).at(-1)).toEqual(
    {
      role: "user",
      content: "执行 @known-skill",
      skills: [{ id: "known-skill", name: "known-skill", mention: { start: 3, end: 14, text: "@known-skill" } }],
    })
  expect(events.filter((event) => event !== "run.phase")).toEqual(["skill.activated", "assistant.thinking", "model.attempt", "session.completed", "run.usage", "run.settled"])
})

test("cancels a Skill activation waiting for permission", async () => {
  const directory = process.cwd()
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  const broker = createNexumPermissionBroker()
  let modelCalled = false
  const model: ModelPort = {
    async *prompt() {
      modelCalled = true
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = { async execute() { return { ok: true, output: "unused" } } }
  const events: string[] = []
  const eventSink: EventSink = { async publish(event) { events.push(event.type) } }
  const skills = createNexumSkillInvocationPort({ registry: registryFor(["known-skill"]), permission: broker })
  const loop = createNexumCodingLoop({ model, tool, permission: broker, sessions, events: eventSink, skills })
  const run = loop.run({
    sessionID: session.sessionID,
    text: "执行 @known-skill",
    skills: [{ id: "known-skill", name: "known-skill", mention: { start: 3, end: 14, text: "@known-skill" } }],
  })

  while ((await broker.list(session.sessionID)).length === 0) await Bun.sleep(1)
  await loop.cancel(session.sessionID)
  const completed = await run

  expect(completed.status).toBe("cancelled")
  expect(modelCalled).toBe(false)
  expect(events.filter((event) => event !== "run.phase")).toEqual(["skill.failed", "session.cancelled", "run.usage", "run.settled"])
})
