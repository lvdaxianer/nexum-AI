import { expect, test } from "bun:test"
import type { NexumSubagentCoordinator } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { createNexumToolRegistry } from "../src/local-tools.ts"

test("registers subagent tools and returns an async-safe activation receipt", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-application", name: "parent" })
  let activated: "spawn" | "fork" | undefined
  let activationSignal: AbortSignal | undefined
  const coordinator: NexumSubagentCoordinator = {
    spawn: async (input) => {
      activated = "spawn"
      activationSignal = input.signal
      return {
        parentSessionID: input.parentSessionID,
        childSessionID: "child_spawn",
        name: input.name,
        mode: input.mode ?? "continuable",
        status: "started",
        executionID: "execution_spawn",
        idempotent: false,
      }
    },
    fork: async (input) => {
      activated = "fork"
      activationSignal = input.signal
      return {
        parentSessionID: input.parentSessionID,
        childSessionID: "child_fork",
        name: input.name,
        mode: input.mode ?? "continuable",
        status: "started",
        executionID: "execution_fork",
        idempotent: false,
      }
    },
    prompt: async (input) => ({
      parentSessionID: input.parentSessionID,
      childSessionID: input.childSessionID,
      name: "worker",
      mode: "continuable",
      status: "started",
      executionID: "execution_prompt",
      idempotent: false,
    }),
    list: async () => [],
    isOrchestrating: async () => false,
    get: async () => undefined,
    cancel: async () => { throw new Error("not used") },
    closeChildren: async () => undefined,
    integrateWorkspace: async () => { throw new Error("not used") },
    cleanupWorkspace: async () => { throw new Error("not used") },
    flushSettlements: async () => undefined,
    collect: async () => ({
      resultID: "child_fork:execution_fork",
      parentSessionID: parent.sessionID,
      childSessionID: "child_fork",
      executionID: "execution_fork",
      status: "completed",
      summary: "完成",
      completedAt: "2026-11-24T00:00:01.000Z",
      version: 1,
    }),
    listPermissions: async () => [],
    replyPermission: async () => "allow_once",
    recover: async () => [],
  }
  const registry = createNexumToolRegistry({ sessions, subagent: coordinator })
  expect(registry.names).toEqual(expect.arrayContaining(["subagent", "subagent_fork"]))
  expect(registry.names).toContain("subagent_collect")
  expect(registry.definitions.find((definition) => definition.name === "subagent")?.description).toContain("复杂")
  expect(registry.definitions.find((definition) => definition.name === "subagent")?.description).toContain("自动")
  expect(registry.definitions.find((definition) => definition.name === "subagent")?.description).toContain("结束当前回合")
  expect(registry.definitions.find((definition) => definition.name === "subagent")?.description).toContain("subagent_collect")
  expect(registry.definitions.find((definition) => definition.name === "subagent_collect")?.description).toContain("完整结果")
  expect(registry.definitions.find((definition) => definition.name === "subagent_collect")?.parameters).toMatchObject({
    required: ["childSessionID"],
  })
  const controller = new AbortController()
  const result = await registry.port.execute({
    sessionID: parent.sessionID,
    toolName: "subagent_fork",
    action: "subagent_fork",
    resource: "subagent_fork",
    input: { name: "forker", text: "continue this", mode: "one_shot" },
    signal: controller.signal,
  })
  expect(activated).toBe("fork")
  expect(result).toMatchObject({ ok: true })
  expect(JSON.parse(result.output)).toMatchObject({ childSessionID: "child_fork", mode: "one_shot" })
  expect(activationSignal).toBe(controller.signal)
  const collected = await registry.port.execute({
    sessionID: parent.sessionID,
    toolName: "subagent_collect",
    action: "subagent_collect",
    resource: "subagent_collect",
    input: { childSessionID: "child_fork" },
  })
  expect(collected).toMatchObject({ ok: true })
  expect(JSON.parse(collected.output)).toMatchObject({ childSessionID: "child_fork", status: "completed" })
})
