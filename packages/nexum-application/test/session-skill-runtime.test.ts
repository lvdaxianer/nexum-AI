import { expect, test } from "bun:test"
import type { NexumSkillRegistry, PermissionPort } from "@nexum/core"
import { createInMemorySessionSkillBindingStore } from "@nexum/persistence"
import { createNexumSessionSkillInvocationPort, createNexumSessionSkillRuntime } from "../src/session-skill-runtime.ts"

function registryFor(status: "ready" | "invalid" = "ready", digest = "digest-review"): NexumSkillRegistry {
  const skill = {
    id: "review",
    name: "review",
    description: "review skill",
    digest,
    fileCount: 1,
    files: ["SKILL.md"],
    status,
    diagnostics: [],
    read: async () => "# Review",
  } as const
  return {
    async list() { return [skill] },
    async get(id) { return id === skill.id ? skill : undefined },
    async register() { return skill },
    async refresh() {},
    async unregister() {},
    async remove() {},
  }
}

test("隔离 Session Skill binding 并通过 skill.use 权限启用", async () => {
  const requests: string[] = []
  const permission: PermissionPort = {
    async evaluate(request) {
      requests.push(`${request.sessionID}:${request.action}:${request.resource}`)
      return "allow"
    },
  }
  const runtime = createNexumSessionSkillRuntime({
    registry: registryFor(),
    store: createInMemorySessionSkillBindingStore(),
    permission,
  })

  await runtime.enable("session-a", "review")

  expect(await runtime.list("session-a")).toMatchObject([{ skillID: "review", status: "enabled", skillDigest: "digest-review" }])
  expect(await runtime.list("session-b")).toEqual([])
  expect(requests).toEqual(["session-a:skill.use:review"])

  await runtime.disable("session-a", "review")
  expect(await runtime.list("session-a")).toEqual([])
})

test("reconciles Skill digest and marks missing or invalid Skills unavailable", async () => {
  const store = createInMemorySessionSkillBindingStore()
  let registry = registryFor()
  const runtime = createNexumSessionSkillRuntime({
    registry: {
      async list() { return registry.list() },
      async get(id) { return registry.get(id) },
      async register() { return registry.register("") },
      async refresh() { return registry.refresh() },
      async unregister() { return registry.unregister("") },
      async remove() { return registry.remove("") },
    },
    store,
    permission: { async evaluate() { return "allow" } },
  })

  await store.replace("session-a", [{ sessionID: "session-a", skillID: "review", skillDigest: "old-digest", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" }])
  expect(await runtime.reconcile("session-a")).toMatchObject([{ skillID: "review", skillDigest: "digest-review", status: "enabled" }])

  registry = registryFor("invalid", "digest-invalid")
  expect(await runtime.reconcile("session-a")).toMatchObject([{ skillID: "review", skillDigest: "digest-review", status: "unavailable" }])
})

test("refreshes owned Session sources before reconciling enabled bindings", async () => {
  const store = createInMemorySessionSkillBindingStore()
  let available = true
  let refreshCount = 0
  const summary = {
    id: "review",
    name: "review",
    description: "review skill",
    digest: "digest-review",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    namespace: "session" as const,
    sessionID: "session-a",
  }
  const registry: NexumSkillRegistry = {
    async list() { return [] },
    async listFor() { return available ? [summary] : [] },
    async get() { return undefined },
    async register() { return summary },
    async refresh() {},
    async refreshFor() { refreshCount += 1; available = false },
    async unregister() {},
    async remove() {},
  }
  const runtime = createNexumSessionSkillRuntime({ registry, store, permission: { async evaluate() { return "allow" } } })

  await store.replace("session-a", [{ sessionID: "session-a", skillID: "review", skillDigest: "digest-review", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" }])

  expect(await runtime.reconcile("session-a")).toMatchObject([{ skillID: "review", status: "unavailable" }])
  expect(refreshCount).toBe(1)
})

test("adds a private Skill source and binds it with Session ownership", async () => {
  const registry = registryFor()
  const runtime = createNexumSessionSkillRuntime({
    registry: {
      ...registry,
      async registerFor(owner, input) {
        expect(owner).toEqual({ namespace: "session", sessionID: "session-a" })
        expect(input).toEqual({ name: "review", path: "/tmp/review" })
        return (await registry.get("review"))!
      },
    },
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })

  await runtime.add("session-a", { name: "review", path: "/tmp/review" })

  expect(await runtime.list("session-a")).toMatchObject([{ skillID: "review", status: "enabled" }])
})

test("passes enabled Session Skill bindings to every invocation", async () => {
  let received: readonly string[] | undefined
  const runtime = createNexumSessionSkillRuntime({
    registry: registryFor(),
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })
  await runtime.enable("session-a", "review")
  const invocation = createNexumSessionSkillInvocationPort({
    invocation: {
      async resolve(input) {
        received = input.sessionSkills?.map((binding) => binding.skillID)
        return { skills: [], systemMessages: [] }
      },
    },
    sessionSkills: runtime,
  })

  await invocation.resolve({ sessionID: "session-a", text: "继续工作" })

  expect(received).toEqual(["review"])
})

test("updates a private Skill while preserving its Session binding", async () => {
  const registry = registryFor()
  const runtime = createNexumSessionSkillRuntime({
    registry: {
      ...registry,
      async listFor() {
        return [{ ...(await registry.get("review"))!, digest: "digest-review-v2" }]
      },
      async updateFor(owner, id, input) {
        expect(owner).toEqual({ namespace: "session", sessionID: "session-a" })
        expect(id).toBe("review")
        expect(input).toEqual({ name: "review", path: "/tmp/review-v2" })
        return { ...(await registry.get("review"))!, digest: "digest-review-v2" }
      },
    },
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "allow" } },
  })

  await runtime.enable("session-a", "review")
  await runtime.update("session-a", "review", { name: "review", path: "/tmp/review-v2" })

  expect(await runtime.list("session-a")).toMatchObject([{ skillID: "review", skillDigest: "digest-review-v2" }])
})

test("checks permission before replacing a private Skill source", async () => {
  let updates = 0
  const registry = registryFor()
  const runtime = createNexumSessionSkillRuntime({
    registry: {
      ...registry,
      async listFor() { return [(await registry.get("review"))!] },
      async updateFor() {
        updates += 1
        return (await registry.get("review"))!
      },
    },
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate() { return "deny" } },
  })

  await expect(runtime.update("session-a", "review", { name: "review", path: "/tmp/review-v2" })).rejects.toMatchObject({ code: "skill_permission_denied" })
  expect(updates).toBe(0)
})

test("forks enabled Skill bindings and re-evaluates target permission", async () => {
  const sourceSkill = {
    id: "review",
    name: "review",
    description: "review",
    digest: "digest-review",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    namespace: "session" as const,
    sessionID: "session-a",
  }
  const registry = registryFor()
  const permissions: string[] = []
  const runtime = createNexumSessionSkillRuntime({
    registry: {
      ...registry,
      async listFor(owner) {
        return owner.namespace === "session" && owner.sessionID === "session-a" ? [sourceSkill] : [{ ...sourceSkill, sessionID: "session-b" }]
      },
      async copySession() {},
    },
    store: createInMemorySessionSkillBindingStore(),
    permission: { async evaluate(request) { permissions.push(request.sessionID); return "allow" } },
  })

  await runtime.enable("session-a", "review")
  await runtime.fork("session-a", "session-b")

  expect(await runtime.list("session-b")).toMatchObject([{ skillID: "review", status: "enabled" }])
  expect(permissions).toEqual(["session-a", "session-b"])
})
