import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  type EventSink,
  type ModelPort,
  type PermissionPort,
  type ToolRequest,
  type ToolPort,
} from "../src/index.ts"
import { createNexumCodingLoop, createNexumPermissionBroker, createNexumSessionService } from "./test-ports.ts"
import { createFileInteractionStore, createInMemoryInteractionStore } from "../../nexum-persistence/src/interaction-store.ts"
import { createInMemoryPermissionPolicyStore } from "../../nexum-persistence/src/permission-policy-store.ts"

async function makeSession() {
  const directory = await mkdtemp(join(tmpdir(), "nexum-permission-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  return { directory, sessions, session }
}

function modelForTool(): ModelPort {
  return {
    async *prompt(input) {
      if (input.toolResults?.length) {
        yield { type: "completed" }
        return
      }
      yield { type: "tool-call", toolName: "read", toolInput: { path: "README.md" } }
    },
  }
}

function events(): EventSink {
  return { async publish() {} }
}

test("blocks a tool until allow_once approval and then resumes", async () => {
  const { directory, sessions, session } = await makeSession()
  const permission = createNexumPermissionBroker()
  let executions = 0
  const tool: ToolPort = {
    async execute() {
      executions += 1
      return { ok: true, output: "approved" }
    },
  }
  const loop = createNexumCodingLoop({
    model: modelForTool(),
    tool,
    permission,
    sessions,
    events: events(),
  })

  const run = loop.run({ sessionID: session.sessionID, text: "读取文件" })
  await Bun.sleep(10)
  const pending = await permission.list(session.sessionID)

  expect(pending).toHaveLength(1)
  expect(executions).toBe(0)
  await permission.reply({ sessionID: session.sessionID, requestID: pending[0]!.id, decision: "allow_once" })
  expect((await run).status).toBe("completed")
  expect(executions).toBe(1)
  expect(await permission.reply({ sessionID: session.sessionID, requestID: pending[0]!.id, decision: "deny" })).toBe(
    "allow_once",
  )

  await rm(directory, { recursive: true, force: true })
})

test("publishes a redacted permission.requested event while approval is pending", async () => {
  const { directory, sessions, session } = await makeSession()
  const permission = createNexumPermissionBroker()
  const published: Array<{ type: string; data?: Record<string, unknown> }> = []
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "tool-call", toolName: "shell", toolInput: { command: "echo api_key=secret-value" } }
      },
    },
    tool: {
      async execute() {
        return { ok: true, output: "never" }
      },
    },
    permission,
    sessions,
    events: {
      async publish(event) {
        published.push({ type: event.type, data: event.data })
      },
    },
  })

  const run = loop.run({ sessionID: session.sessionID, text: "执行命令" })
  await Bun.sleep(0)
  const pending = (await permission.list(session.sessionID))[0]!
  const requested = published.find((event) => event.type === "permission.requested")

  expect(requested?.data).toMatchObject({ requestID: pending.id, action: "shell" })
  expect(JSON.stringify(requested?.data)).not.toContain("secret-value")
  await permission.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "deny" })
  await expect(run).rejects.toThrow("工具请求被拒绝")
  await rm(directory, { recursive: true, force: true })
})

test("publishes nested permission requests from the same tool execution", async () => {
  const { directory, sessions, session } = await makeSession()
  const broker = createNexumPermissionBroker()
  const published: Array<{ type: string; data?: Record<string, unknown> }> = []
  const permission: PermissionPort = {
    async evaluate(request) {
      if (request.action === "skill.manage") return "allow"
      return broker.evaluate(request)
    },
    observe: broker.observe,
  }
  const loop = createNexumCodingLoop({
    model: {
      async *prompt(input) {
        if (input.toolResults?.length) {
          yield { type: "completed" }
          return
        }
        yield {
          type: "tool-call",
          toolName: "skill_registry",
          toolInput: { operation: "add", scope: "session", name: "example-skill" },
        }
      },
    },
    tool: {
      async execute(request) {
        const effect = await permission.evaluate({
          sessionID: request.sessionID,
          toolName: "skill",
          action: "skill.use",
          resource: "example-skill",
          input: { skillID: "example-skill" },
        })
        return { ok: effect === "allow", output: effect }
      },
    },
    permission,
    sessions,
    events: {
      async publish(event) {
        published.push({ type: event.type, data: event.data })
      },
    },
  })

  const run = loop.run({ sessionID: session.sessionID, text: "绑定 Skill" })
  await Bun.sleep(10)
  const pending = (await broker.list(session.sessionID))[0]!
  expect(published.find((event) => event.type === "permission.requested")?.data).toMatchObject({
    requestID: pending.id,
    action: "skill.use",
    resource: "example-skill",
  })
  await broker.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "allow_once" })
  expect((await run).status).toBe("completed")
  await rm(directory, { recursive: true, force: true })
})

test("denying a pending request fails the run without executing the tool", async () => {
  const { directory, sessions, session } = await makeSession()
  const permission = createNexumPermissionBroker()
  let executions = 0
  const tool: ToolPort = {
    async execute() {
      executions += 1
      return { ok: true, output: "must not run" }
    },
  }
  const loop = createNexumCodingLoop({
    model: modelForTool(),
    tool,
    permission,
    sessions,
    events: events(),
  })

  const run = loop.run({ sessionID: session.sessionID, text: "读取文件" })
  await Bun.sleep(0)
  const pending = (await permission.list(session.sessionID))[0]!
  await permission.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "deny" })

  await expect(run).rejects.toThrow("工具请求被拒绝")
  expect(executions).toBe(0)
  expect((await sessions.get(session.sessionID))?.status).toBe("failed")

  await rm(directory, { recursive: true, force: true })
})

test("allow_always automatically approves the next matching action and resource", async () => {
  const first = await makeSession()
  const second = await makeSession()
  const permission = createNexumPermissionBroker()
  const executions: string[] = []
  const tool: ToolPort = {
    async execute(request) {
      executions.push(request.sessionID)
      return { ok: true, output: "approved" }
    },
  }
  const loop = (sessions: typeof first.sessions) =>
    createNexumCodingLoop({ model: modelForTool(), tool, permission, sessions, events: events() })

  const firstRun = loop(first.sessions).run({ sessionID: first.session.sessionID, text: "读取文件" })
  await Bun.sleep(0)
  const firstPending = (await permission.list(first.session.sessionID))[0]!
  await permission.reply({ sessionID: first.session.sessionID, requestID: firstPending.id, decision: "allow_always" })
  await firstRun

  const secondRun = loop(second.sessions).run({ sessionID: second.session.sessionID, text: "读取文件" })
  expect((await secondRun).status).toBe("completed")
  expect(executions).toEqual([first.session.sessionID, second.session.sessionID])
  expect(await permission.list(second.session.sessionID)).toEqual([])

  await rm(first.directory, { recursive: true, force: true })
  await rm(second.directory, { recursive: true, force: true })
})

test("goal mode auto-allows ask decisions without creating a pending request", async () => {
  const { directory, sessions, session } = await makeSession()
  await sessions.setGoalMode(session.sessionID, true)
  const permission = createNexumPermissionBroker({ isGoalMode: async (sessionID) => Boolean((await sessions.get(sessionID))?.goalMode) })

  const evaluation = await permission.evaluate({
    sessionID: session.sessionID,
    toolName: "read",
    action: "read",
    resource: "README.md",
    input: { path: "README.md" },
  })

  expect(evaluation).toBe("allow")
  expect(await permission.list(session.sessionID)).toEqual([])
  await rm(directory, { recursive: true, force: true })
})

test("goal mode overrides an explicit deny policy", async () => {
  const { directory, sessions, session } = await makeSession()
  await sessions.setGoalMode(session.sessionID, true)
  const policy = createInMemoryPermissionPolicyStore()
  await policy.add({ action: "read", resource: "README.md", effect: "deny", scope: "session", sessionID: session.sessionID })
  const permission = createNexumPermissionBroker({
    policyStore: policy,
    isGoalMode: async (sessionID) => Boolean((await sessions.get(sessionID))?.goalMode),
  })

  await expect(permission.evaluate({
    sessionID: session.sessionID,
    toolName: "read",
    action: "read",
    resource: "README.md",
    input: { path: "README.md" },
  })).resolves.toBe("allow")
  await rm(directory, { recursive: true, force: true })
})

test("external access is automatically approved in goal mode", async () => {
  const { directory, sessions, session } = await makeSession()
  await sessions.setGoalMode(session.sessionID, true)
  const permission = createNexumPermissionBroker({
    isGoalMode: async (sessionID) => Boolean((await sessions.get(sessionID))?.goalMode),
  })
  const evaluation = await permission.evaluate({
    sessionID: session.sessionID,
    toolName: "read",
    action: "read",
    resource: "/Users/example/outside.txt",
    space: "external",
    requiresExplicitConsent: true,
    input: { path: "/Users/example/outside.txt" },
  })

  expect(evaluation).toBe("allow")
  expect(await permission.list(session.sessionID)).toEqual([])
  await rm(directory, { recursive: true, force: true })
})

test("enabling goal mode settles existing permissions as allow-once", async () => {
  let goalMode = false
  const interactionStore = createInMemoryInteractionStore()
  const broker = createNexumPermissionBroker({
    interactionStore,
    policyStore: createInMemoryPermissionPolicyStore(),
    isGoalMode: async () => goalMode,
  })
  const evaluation = broker.evaluate({
    sessionID: "session-goal-activation",
    toolName: "read",
    action: "read",
    resource: "README.md",
    input: { path: "README.md" },
  })

  await Bun.sleep(0)
  const pending = (await broker.list("session-goal-activation"))[0]!
  expect((await interactionStore.list()).map((record) => record.requestID)).toEqual([pending.id])

  goalMode = true
  await broker.activateGoalMode!("session-goal-activation")

  expect(await evaluation).toBe("allow")
  expect(await broker.list("session-goal-activation")).toEqual([])
  expect(await interactionStore.list()).toEqual([])
})

test("external access does not accept an action-specific broad wildcard allow rule", async () => {
  const policy = createInMemoryPermissionPolicyStore()
  await policy.add({ action: "read", resource: "*", effect: "allow", scope: "global" })
  const permission = createNexumPermissionBroker({ policyStore: policy })
  const evaluation = permission.evaluate({
    sessionID: "session-external-wildcard",
    toolName: "shell",
    action: "shell",
    resource: "cat /tmp/outside.txt",
    space: "external",
    requiresExplicitConsent: true,
    input: { command: "cat /tmp/outside.txt" },
  })

  await Bun.sleep(0)
  const pending = (await permission.list("session-external-wildcard"))[0]!
  expect(pending.action).toBe("external_directory")
  await permission.reply({ sessionID: "session-external-wildcard", requestID: pending.id, decision: "allow_once" })
  await expect(evaluation).resolves.toBe("allow")
})

test("full access allows external access without creating a pending permission", async () => {
  const policy = createInMemoryPermissionPolicyStore()
  await policy.add({ action: "*", resource: "*", effect: "allow", scope: "global" })
  const permission = createNexumPermissionBroker({ policyStore: policy })

  await expect(permission.evaluate({
    sessionID: "session-full-access",
    toolName: "read",
    action: "read",
    resource: "/tmp/outside.txt",
    space: "external",
    requiresExplicitConsent: true,
    input: { path: "/tmp/outside.txt" },
  })).resolves.toBe("allow")
  expect(await permission.list("session-full-access")).toEqual([])
})

test("classifies a tool request before permission and rechecks it before execution", async () => {
  const { directory, sessions, session } = await makeSession()
  const permission = createNexumPermissionBroker()
  let classifications = 0
  let executedRequest: ToolRequest | undefined
  const published: Array<{ type: string; data?: Record<string, unknown> }> = []
  const loop = createNexumCodingLoop({
    model: modelForTool(),
    tool: {
      async execute(request) {
        executedRequest = request
        return { ok: true, output: "approved" }
      },
    },
    permission,
    sessions,
    events: {
      async publish(event) {
        published.push({ type: event.type, data: event.data })
      },
    },
    resourceSpace: {
      async classify() {
        classifications += 1
        return { space: "external", requiresExplicitConsent: true }
      },
    },
  })

  const run = loop.run({ sessionID: session.sessionID, text: "读取外部文件" })
  await Bun.sleep(0)
  const pending = (await permission.list(session.sessionID))[0]!
  expect(classifications).toBe(1)
  expect(published.find((event) => event.type === "permission.requested")?.data).toMatchObject({
    requestID: pending.id,
    action: "external_directory",
    space: "external",
    requiresExplicitConsent: true,
  })
  await permission.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "allow_once" })
  await run
  expect(classifications).toBe(2)
  expect(executedRequest).toMatchObject({ space: "external", requiresExplicitConsent: true })
  await rm(directory, { recursive: true, force: true })
})

test("cancelling a run also resolves its pending permission request", async () => {
  const { directory, sessions, session } = await makeSession()
  const permission = createNexumPermissionBroker()
  const loop = createNexumCodingLoop({
    model: modelForTool(),
    tool: {
      async execute() {
        return { ok: true, output: "must not run" }
      },
    },
    permission,
    sessions,
    events: events(),
  })

  const run = loop.run({ sessionID: session.sessionID, text: "读取文件" })
  await Bun.sleep(0)
  expect(await permission.list(session.sessionID)).toHaveLength(1)
  expect((await loop.cancel(session.sessionID)).status).toBe("cancelled")
  const result = await Promise.race([run, Bun.sleep(100).then(() => undefined)])

  expect(result?.status).toBe("cancelled")
  expect(await permission.list(session.sessionID)).toEqual([])
  await rm(directory, { recursive: true, force: true })
})

test("redacts credential-shaped values from permission requests", async () => {
  const broker = createNexumPermissionBroker()
  const request: ToolRequest = {
    sessionID: "session-redaction",
    toolName: "shell",
    action: "shell",
    resource: "curl -H 'Authorization: Bearer super-secret-token' --data 'api_key=sk-live-value'",
    input: { command: "curl -H 'Authorization: Bearer super-secret-token' --data 'api_key=sk-live-value'" },
  }
  const evaluation = broker.evaluate(request)
  await Bun.sleep(0)
  const pending = (await broker.list(request.sessionID))[0]!

  expect(pending.resource).not.toContain("super-secret-token")
  expect(pending.resource).not.toContain("sk-live-value")
  await broker.reply({ sessionID: request.sessionID, requestID: pending.id, decision: "deny" })
  expect(await evaluation).toBe("deny")
})

test("persists pending permissions and marks them recovery_required after a new store is opened", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-permission-recovery-"))
  const filePath = join(root, "interactions.json")
  const store = createFileInteractionStore({ filePath })
  const broker = createNexumPermissionBroker({ interactionStore: store })
  const evaluation = broker.evaluate({
    sessionID: "session-recovery",
    toolName: "shell",
    action: "shell",
    resource: "pwd",
    input: { command: "pwd" },
  })

  await Bun.sleep(10)
  const pending = (await broker.list("session-recovery"))[0]!
  expect((await store.list())[0]).toMatchObject({ requestID: pending.id, status: "pending" })

  const restarted = createFileInteractionStore({ filePath })
  expect((await restarted.list())[0]).toMatchObject({ requestID: pending.id, status: "recovery_required" })
  await expect(
    createNexumPermissionBroker({ interactionStore: restarted }).reply({
      sessionID: "session-recovery",
      requestID: pending.id,
      decision: "allow_once",
    }),
  ).rejects.toMatchObject({ code: "not_found" })

  await broker.reply({ sessionID: "session-recovery", requestID: pending.id, decision: "deny" })
  await evaluation
  await rm(root, { recursive: true, force: true })
})
