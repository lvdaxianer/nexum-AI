import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import {
  createEmbeddedRuntime,
  createLocalRuntime,
  createSqliteRuntime,
  createNexumToolRegistry,
  createNexumModelSnapshotPort,
} from "../src/index.ts"
import {
  createFileMemory,
  createFileRolePromptStore,
} from "@nexum/persistence-file"
import {
  createInMemoryMcpServerConfigStore,
  createMemoryPersistence,
  createInMemorySessionStore,
  createNexumModelConfigStore,
} from "@nexum/persistence-memory"
import { createHttpMcpAdapter, createLocalHostAdapter, createOpenAICompatibleModelPort } from "../../nexum-integrations/src/index.ts"
import { createNexumModelAdapterRegistry, createNexumModelProtocolRegistry, createNexumSessionService, NexumModelError, NexumRunError, normalizeNexumToolRequest, type McpConnection, type McpServerConfigStore, type ModelPort, type NexumCodingLoop } from "@nexum/core"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("creates an embedded runtime with memory, host and event capabilities", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-runtime-"))
  directories.push(directory)
  const model: ModelPort = {
    async *prompt() {
      yield { type: "text", content: "完成" }
      yield { type: "completed" }
    },
  }
  const runtime = createEmbeddedRuntime({ model })
  const session = await runtime.sessions.create({ directory })

  expect(runtime.capabilities().find((item) => item.id === "memory")?.status).toBe("enabled")
  expect(runtime.capabilities().find((item) => item.id === "mcp")?.status).toBe("disabled")
  expect((await runtime.prompt({ sessionID: session.sessionID, text: "开始" })).status).toBe("completed")
  await runtime.close()
})

test("default runtime requests consent before a Shell reaches outside the workspace", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-runtime-space-gate-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({
    model: {
      async *prompt(input) {
        if (input.toolResults?.length) {
          yield { type: "completed" }
          return
        }
        yield { type: "tool-call", toolName: "shell", toolInput: { command: "cat ~/Downloads/report.xlsx" } }
      },
    },
  })
  const session = await runtime.sessions.create({ directory })
  const run = runtime.codingLoop.run({ sessionID: session.sessionID, text: "读取下载目录的文件" })

  await Bun.sleep(100)
  const pending = (await runtime.permissionBroker.list(session.sessionID))[0]!
  expect(pending).toMatchObject({ action: "external_directory", space: "external", requiresExplicitConsent: true })
  await runtime.permissionBroker.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "deny" })
  await expect(run).rejects.toThrow("工具请求被拒绝")
  await runtime.close()
})

test("keeps the parent Coding Loop alive while it orchestrates a child", async () => {
  let parentSessionID = ""
  let parentModelCalls = 0
  const runtime = createEmbeddedRuntime({
    runTimeoutMs: 200,
    model: {
      async *prompt(input) {
        if (input.sessionID !== parentSessionID) {
          yield { type: "text", content: "子任务完成" }
          yield { type: "completed" }
          return
        }
        parentModelCalls += 1
        if (parentModelCalls === 1) {
          yield { type: "tool-call", toolCallID: "call_child", toolName: "subagent", toolInput: { name: "worker", text: "执行子任务", mode: "one_shot" } }
          return
        }
        if (parentModelCalls === 2) {
          const [child] = await runtime.subagentCoordinator.list(parentSessionID)
          yield { type: "tool-call", toolCallID: "call_collect", toolName: "subagent_collect", toolInput: { childSessionID: child.childSessionID } }
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 35))
        yield { type: "text", content: "父任务已汇总" }
        yield { type: "completed" }
      },
    },
  })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始编排" })).resolves.toMatchObject({ status: "idle" })
  const [child] = await runtime.subagentCoordinator.list(parent.sessionID)
  expect(child).toMatchObject({ status: "completed", activityState: "closed", result: { summary: "子任务完成" } })
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const messages = await runtime.messageStore.load(parent.sessionID)
    if (messages.some((message) => message.role === "assistant" && message.content?.includes("父任务已汇总"))) break
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  expect(parentModelCalls).toBeGreaterThanOrEqual(3)
  expect((await runtime.messageStore.load(parent.sessionID)).some((message) => message.role === "assistant" && message.content?.includes("父任务已汇总"))).toBe(true)
  await runtime.close()
})

test("lets child settlements wake the parent until all thirty children complete", async () => {
  let parentSessionID = ""
  let parentModelCalls = 0
  const runtime = createEmbeddedRuntime({
    maxSubagentConcurrentChildren: 30,
    model: {
      async *prompt(input) {
        if (input.sessionID !== parentSessionID) {
          await new Promise((resolve) => setTimeout(resolve, 5))
          yield { type: "text", content: "子任务完成" }
          yield { type: "completed" }
          return
        }
        parentModelCalls += 1
        if (parentModelCalls <= 30) {
          yield {
            type: "tool-call",
            toolCallID: `call_child_${parentModelCalls}`,
            toolName: "subagent",
            toolInput: { name: `worker-${parentModelCalls}`, text: "执行子任务", mode: "one_shot" },
          }
          return
        }
        yield { type: "text", content: "30 个子任务已汇总" }
        yield { type: "completed" }
      },
    },
  })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始编排 30 个子任务" })).resolves.toMatchObject({ status: "idle" })

  for (let attempt = 0; attempt < 500; attempt += 1) {
    const current = await runtime.subagentCoordinator.list(parent.sessionID)
    if (current.length === 30 && current.every((child) => child.status === "completed" && child.activityState === "closed" && child.settlement?.status === "delivered")) break
    await new Promise((resolve) => setTimeout(resolve, 5))
  }

  const children = await runtime.subagentCoordinator.list(parent.sessionID)
  expect(children).toHaveLength(30)
  expect(children.every((child) => child.status === "completed" && child.activityState === "closed")).toBe(true)
  expect(children.every((child) => child.settlement?.status === "delivered")).toBe(true)
  const runtimeMessages = (await runtime.messageStore.load(parent.sessionID)).filter((message) => "source" in message && message.source === "runtime")
  expect(runtimeMessages).toHaveLength(1)
  expect(runtimeMessages[0]?.content ?? "").toContain("30")
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if ((await runtime.sessions.get(parent.sessionID))?.status === "completed") break
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  await expect(runtime.sessions.get(parent.sessionID)).resolves.toMatchObject({ status: "completed" })
  expect((await runtime.subagentCoordinator.list(parent.sessionID)).every((child) => child.settlement?.continuationStatus === "completed")).toBe(true)
  await runtime.close()
})

test("allows the parent run to complete before an uncollected child settles", async () => {
  let parentSessionID = ""
  let parentModelCalls = 0
  const runtime = createEmbeddedRuntime({
    model: {
      async *prompt(input) {
        if (input.sessionID !== parentSessionID) {
          await new Promise((resolve) => setTimeout(resolve, 40))
          yield { type: "text", content: "子任务完成" }
          yield { type: "completed" }
          return
        }
        parentModelCalls += 1
        if (parentModelCalls === 1) {
          yield { type: "tool-call", toolCallID: "call_child", toolName: "subagent", toolInput: { name: "worker", text: "执行子任务", mode: "one_shot" } }
          return
        }
        yield { type: "text", content: "父任务已完成" }
        yield { type: "completed" }
      },
    },
  })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID
  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始编排" })).resolves.toMatchObject({ status: "idle" })

  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "running", activityState: "active" }])
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const [child] = await runtime.subagentCoordinator.list(parent.sessionID)
    if (child?.settlement?.continuationStatus === "completed") break
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "completed", result: { summary: "子任务完成" }, settlement: { continuationStatus: "completed" } },
  ])
  await runtime.close()
})

test("continues a completed goal parent when children settle in separate batches", async () => {
  let parentSessionID = ""
  let parentModelCalls = 0
  let childCount = 0
  const runtime = createEmbeddedRuntime({
    model: {
      async *prompt(input) {
        if (input.sessionID !== parentSessionID) {
          await new Promise((resolve) => setTimeout(resolve, input.sessionID.endsWith("2") ? 80 : 10))
          yield { type: "text", content: "子任务完成" }
          yield { type: "completed" }
          return
        }
        parentModelCalls += 1
        if (parentModelCalls <= 2) {
          childCount += 1
          yield {
            type: "tool-call",
            toolCallID: `call_batch_child_${childCount}`,
            toolName: "subagent",
            toolInput: { name: `batch-worker-${childCount}`, text: "执行批次子任务", mode: "continuable" },
          }
          return
        }
        if (parentModelCalls === 3) {
          yield { type: "text", content: "父任务暂时完成本批" }
          yield { type: "completed" }
          return
        }
        if (parentModelCalls === 4) {
          childCount += 1
          yield {
            type: "tool-call",
            toolCallID: `call_batch_child_${childCount}`,
            toolName: "subagent",
            toolInput: { name: `batch-worker-${childCount}`, text: "执行下一批子任务", mode: "continuable" },
          }
          return
        }
        yield { type: "text", content: "全部批次已完成" }
        yield { type: "completed" }
      },
    },
  })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始多批次编排" })).resolves.toMatchObject({ status: "idle" })
  for (let attempt = 0; attempt < 200 && (await runtime.subagentCoordinator.list(parent.sessionID)).length < 3; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }

  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toHaveLength(3)
  expect(parentModelCalls).toBeGreaterThanOrEqual(5)
  await runtime.close()
})

test("releases the parent run while a long child is still running", { timeout: 10_000 }, async () => {
  let parentSessionID = ""
  let parentModelCalls = 0
  const childDelayMs = 5_200
  const runtime = createEmbeddedRuntime({
    model: {
      async *prompt(input) {
        if (input.sessionID !== parentSessionID) {
          await new Promise((resolve) => setTimeout(resolve, childDelayMs))
          yield { type: "text", content: "长子任务完成" }
          yield { type: "completed" }
          return
        }
        parentModelCalls += 1
        if (parentModelCalls === 1) {
          yield { type: "tool-call", toolCallID: "call_long_child", toolName: "subagent", toolInput: { name: "long-worker", text: "执行长任务", mode: "one_shot" } }
          return
        }
        yield { type: "text", content: "父任务已完成" }
        yield { type: "completed" }
      },
    },
  })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID
  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始长子任务编排" })).resolves.toMatchObject({ status: "idle" })

  await new Promise((resolve) => setTimeout(resolve, 20))
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "running" }])
  await new Promise((resolve) => setTimeout(resolve, childDelayMs + 20))
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "completed", activityState: "closed", result: { summary: "长子任务完成" } },
  ])
  await runtime.close()
})

test("does not close active children when the parent run times out", async () => {
  let parentSessionID = ""
  let childCancelled = false
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID === parentSessionID) {
        await runtime.subagentCoordinator.spawn({ parentSessionID, name: "worker", text: "执行子任务", mode: "one_shot" })
        throw new NexumRunError("timeout", "Coding Loop 运行超时")
      }
      while (!childCancelled) await new Promise((resolve) => setTimeout(resolve, 1))
      return runtime.sessions.setStatus(input.sessionID, "cancelled")
    },
    async cancel(sessionID) {
      childCancelled = true
      return runtime.sessions.setStatus(sessionID, "cancelled")
    },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始" })).rejects.toMatchObject({ code: "timeout" })
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "running" }])
  await runtime.subagentCoordinator.closeChildren(parent.sessionID, "parent_cancelled")
  await runtime.close()
})

test("closes active children when the model request times out", async () => {
  let parentSessionID = ""
  let childCancelled = false
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID === parentSessionID) {
        await runtime.subagentCoordinator.spawn({ parentSessionID, name: "worker", text: "执行子任务", mode: "one_shot" })
        throw new NexumModelError("timeout", "模型响应超时")
      }
      while (!childCancelled) await new Promise((resolve) => setTimeout(resolve, 1))
      return runtime.sessions.setStatus(input.sessionID, "cancelled")
    },
    async cancel(sessionID) {
      childCancelled = true
      return runtime.sessions.setStatus(sessionID, "cancelled")
    },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始" })).rejects.toMatchObject({ code: "timeout" })
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "cancelled", activityState: "closed", failureCode: "parent_failed" },
  ])
  await runtime.close()
})

test("keeps direct subagents active after normal parent completion", async () => {
  let parentSessionID = ""
  let childCancelled = false
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID !== parentSessionID) {
        while (!childCancelled) await new Promise((resolve) => setTimeout(resolve, 1))
        return (await runtime.sessions.get(input.sessionID))!
      }
      await runtime.subagentCoordinator.spawn({
        parentSessionID,
        name: "scanner",
        text: "扫描目录",
        mode: "one_shot",
      })
      return runtime.sessions.setStatus(input.sessionID, "completed")
    },
    async cancel(sessionID) {
      if (sessionID !== parentSessionID) childCancelled = true
      return runtime.sessions.setStatus(sessionID, "cancelled")
    },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID
  const prompt = runtime.prompt({ sessionID: parent.sessionID, text: "开始" })
  await prompt
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "running" }])
  await runtime.subagentCoordinator.closeChildren(parent.sessionID, "parent_cancelled")
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "cancelled", activityState: "closed", failureCode: "parent_cancelled" }])
})

test("continues the parent once when an active child finishes later", async () => {
  let parentSessionID = ""
  let continuations = 0
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID === parentSessionID) {
        await runtime.subagentCoordinator.spawn({ parentSessionID, name: "scanner", text: "扫描目录", mode: "continuable" })
      }
      await new Promise((resolve) => setTimeout(resolve, input.sessionID === parentSessionID ? 2 : 8))
      return runtime.sessions.setStatus(input.sessionID, "completed")
    },
    async continue(sessionID) {
      continuations += 1
      await runtime.sessions.setStatus(sessionID, "running")
      return runtime.sessions.setStatus(sessionID, "completed")
    },
    async cancel(sessionID) { return runtime.sessions.setStatus(sessionID, "cancelled") },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID

  await runtime.prompt({ sessionID: parent.sessionID, text: "开始" })
  for (let attempt = 0; attempt < 30 && continuations === 0; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 2))

  expect(continuations).toBe(1)
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "completed", settlement: { continuationStatus: "completed" } }])
})

test("continues after a child settles while the parent run is still finishing", async () => {
  let parentSessionID = ""
  let childSessionID = ""
  let continuations = 0
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID === parentSessionID) {
        const child = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "worker", text: "执行子任务", mode: "one_shot" })
        childSessionID = child.childSessionID
        await new Promise((resolve) => setTimeout(resolve, 5))
        return runtime.sessions.setStatus(input.sessionID, "completed")
      }
      await new Promise((resolve) => setTimeout(resolve, 1))
      return runtime.sessions.setStatus(input.sessionID, "completed")
    },
    async continue(sessionID) {
      continuations += 1
      await runtime.sessions.setStatus(sessionID, "running")
      return runtime.sessions.setStatus(sessionID, "completed")
    },
    async cancel(sessionID) { return runtime.sessions.setStatus(sessionID, "cancelled") },
  }

  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID

  await runtime.prompt({ sessionID: parent.sessionID, text: "开始" })
  for (let attempt = 0; attempt < 100 && continuations === 0; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 2))

  expect(continuations).toBe(1)
  await expect(runtime.subagentCoordinator.get(childSessionID)).resolves.toMatchObject({
    status: "completed",
    settlement: { continuationStatus: "completed" },
  })
  await runtime.close()
})

test("continues again when another child settles during the first continuation", async () => {
  let parentSessionID = ""
  let firstChildSessionID = ""
  let secondChildSessionID = ""
  let releaseFirstChild!: () => void
  let releaseSecondChild!: () => void
  let releaseContinuation!: () => void
  let continuations = 0
  const firstChildReleased = new Promise<void>((resolve) => { releaseFirstChild = resolve })
  const secondChildReleased = new Promise<void>((resolve) => { releaseSecondChild = resolve })
  const continuationStarted = new Promise<void>((resolve) => { releaseContinuation = resolve })
  let runtime: ReturnType<typeof createEmbeddedRuntime>

  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID === parentSessionID) {
        const first = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "first", text: "第一个子任务", mode: "continuable" })
        const second = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "second", text: "第二个子任务", mode: "continuable" })
        firstChildSessionID = first.childSessionID
        secondChildSessionID = second.childSessionID
        return runtime.sessions.setStatus(input.sessionID, "completed")
      }
      if (input.sessionID === firstChildSessionID) {
        await firstChildReleased
        return runtime.sessions.setStatus(input.sessionID, "completed")
      }
      const entry = await runtime.subagentCoordinator.get(input.sessionID)
      if (entry?.name === "first") await firstChildReleased
      else await secondChildReleased
      return runtime.sessions.setStatus(input.sessionID, "completed")
    },
    async continue(sessionID) {
      continuations += 1
      await runtime.sessions.setStatus(sessionID, "running")
      if (continuations === 1) {
        releaseContinuation()
        releaseSecondChild()
        for (let attempt = 0; attempt < 100; attempt += 1) {
          if ((await runtime.subagentCoordinator.get(secondChildSessionID))?.status === "completed") break
          await new Promise((resolve) => setTimeout(resolve, 1))
        }
      }
      return runtime.sessions.setStatus(sessionID, "completed")
    },
    async cancel(sessionID) { return runtime.sessions.setStatus(sessionID, "cancelled") },
  }

  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID
  await runtime.prompt({ sessionID: parent.sessionID, text: "开始" })
  releaseFirstChild()
  await continuationStarted

  for (let attempt = 0; attempt < 100 && continuations < 2; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 2))

  expect(continuations).toBe(2)
  await expect(runtime.subagentCoordinator.get(secondChildSessionID)).resolves.toMatchObject({ settlement: { continuationStatus: "completed" } })
  await runtime.close()
})

test("continues a goal parent again when one-shot children settle in separate phases", async () => {
  let parentSessionID = ""
  let firstChildSessionID = ""
  let secondChildSessionID = ""
  let releaseFirstChild!: () => void
  let releaseSecondChild!: () => void
  let releaseFirstContinuation!: () => void
  let continuations = 0
  const firstChildReleased = new Promise<void>((resolve) => { releaseFirstChild = resolve })
  const secondChildReleased = new Promise<void>((resolve) => { releaseSecondChild = resolve })
  const firstContinuationReleased = new Promise<void>((resolve) => { releaseFirstContinuation = resolve })
  let runtime: ReturnType<typeof createEmbeddedRuntime>

  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID === parentSessionID) {
        const first = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "first", text: "第一个子任务", mode: "one_shot" })
        const second = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "second", text: "第二个子任务", mode: "one_shot" })
        firstChildSessionID = first.childSessionID
        secondChildSessionID = second.childSessionID
        return runtime.sessions.setStatus(input.sessionID, "completed")
      }
      let entry = await runtime.subagentCoordinator.get(input.sessionID)
      for (let attempt = 0; !entry && attempt < 200; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1))
        entry = await runtime.subagentCoordinator.get(input.sessionID)
      }
      await (entry?.name === "first" ? firstChildReleased : secondChildReleased)
      await runtime.messageStore.append?.(input.sessionID, { role: "assistant", content: "子任务完成" })
      return runtime.sessions.setStatus(input.sessionID, "completed")
    },
    async continue(sessionID) {
      continuations += 1
      await runtime.sessions.setStatus(sessionID, "running")
      if (continuations === 1) {
        await firstContinuationReleased
      }
      return runtime.sessions.setStatus(sessionID, "completed")
    },
    async cancel(sessionID) { return runtime.sessions.setStatus(sessionID, "cancelled") },
  }

  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID
  await runtime.prompt({ sessionID: parent.sessionID, text: "开始" })
  await waitForRuntimeSubagentStatus(runtime, firstChildSessionID, "running")
  await waitForRuntimeSubagentStatus(runtime, secondChildSessionID, "running")

  releaseFirstChild()
  await waitForRuntimeSubagentStatus(runtime, firstChildSessionID, "completed")
  await waitForRuntimeSettlementStatus(runtime, firstChildSessionID, "started")
  releaseSecondChild()
  await waitForRuntimeSettlementStatus(runtime, secondChildSessionID, "pending")
  releaseFirstContinuation()

  for (let attempt = 0; attempt < 200 && continuations < 2; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))

  expect(continuations).toBe(2)
  await waitForRuntimeSettlementStatus(runtime, firstChildSessionID, "completed")
  await waitForRuntimeSettlementStatus(runtime, secondChildSessionID, "completed")
  await runtime.close()
})

test("closes direct subagents when the parent coding loop fails", async () => {
  let parentSessionID = ""
  let childCancelled = false
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID !== parentSessionID) {
        while (!childCancelled) await new Promise((resolve) => setTimeout(resolve, 1))
        return (await runtime.sessions.get(input.sessionID))!
      }
      await runtime.subagentCoordinator.spawn({
        parentSessionID,
        name: "scanner",
        text: "扫描目录",
        mode: "one_shot",
      })
      throw new Error("parent failed")
    },
    async cancel(sessionID) {
      if (sessionID !== parentSessionID) childCancelled = true
      return runtime.sessions.setStatus(sessionID, "cancelled")
    },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp" })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始" })).rejects.toThrow("parent failed")
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "cancelled", activityState: "closed", failureCode: "parent_failed" },
  ])
})

test("keeps goal children alive when a parent run fails during orchestration", async () => {
  let parentSessionID = ""
  let childSessionID = ""
  let childCancelled = false
  let continuations = 0
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID !== parentSessionID) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        return runtime.sessions.setStatus(input.sessionID, "completed")
      }
      const child = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "worker", text: "执行子任务", mode: "one_shot" })
      childSessionID = child.childSessionID
      await runtime.sessions.setStatus(input.sessionID, "idle")
      throw new Error("transient parent failure")
    },
    async continue(sessionID) {
      continuations += 1
      await runtime.sessions.setStatus(sessionID, "running")
      return runtime.sessions.setStatus(sessionID, "completed")
    },
    async cancel(sessionID) {
      if (sessionID === childSessionID && (await runtime.sessions.get(sessionID))?.status === "running") childCancelled = true
      return runtime.sessions.setStatus(sessionID, "cancelled")
    },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始" })).rejects.toThrow("transient parent failure")
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([{ status: "running" }])

  for (let attempt = 0; attempt < 100 && continuations === 0; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 2))

  expect(childCancelled).toBe(false)
  expect(continuations).toBe(1)
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "failed", activityState: "closed", failureCode: "evidence_missing", settlement: { continuationStatus: "completed" } },
  ])
  await runtime.close()
})

test("retries a failed goal settlement continuation without another child settlement", async () => {
  let parentSessionID = ""
  let childSessionID = ""
  let continuations = 0
  let releaseChild!: () => void
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const childReady = new Promise<void>((resolve) => { releaseChild = resolve })
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID !== parentSessionID) {
        await childReady
        await runtime.messageStore.append?.(input.sessionID, { role: "assistant", content: "子任务完成" })
        return runtime.sessions.setStatus(input.sessionID, "completed")
      }
      const child = await runtime.subagentCoordinator.spawn({ parentSessionID, name: "worker", text: "执行子任务", mode: "one_shot" })
      childSessionID = child.childSessionID
      await runtime.sessions.setStatus(input.sessionID, "idle")
      throw new Error("transient parent failure")
    },
    async continue(sessionID) {
      continuations += 1
      if (continuations === 1) throw new Error("transient continuation failure")
      await runtime.sessions.setStatus(sessionID, "running")
      return runtime.sessions.setStatus(sessionID, "completed")
    },
    async cancel(sessionID) { return runtime.sessions.setStatus(sessionID, "cancelled") },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID

  await expect(runtime.prompt({ sessionID: parent.sessionID, text: "开始" })).rejects.toThrow("transient parent failure")
  releaseChild()
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if ((await runtime.subagentCoordinator.get(childSessionID))?.status === "completed") break
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  expect(await runtime.subagentCoordinator.get(childSessionID)).toMatchObject({ status: "completed" })

  for (let attempt = 0; attempt < 200 && continuations < 2; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))

  expect(continuations).toBeGreaterThanOrEqual(2)
  await expect(runtime.subagentCoordinator.get(childSessionID)).resolves.toMatchObject({ settlement: { continuationStatus: "completed" } })
  await runtime.close()
})

test("closes direct subagents when the parent runtime is cancelled", async () => {
  let parentSessionID = ""
  let childCancelled = false
  let parentCancelled = false
  let parentStarted: () => void = () => undefined
  let runtime: ReturnType<typeof createEmbeddedRuntime>
  const started = new Promise<void>((resolve) => { parentStarted = resolve })
  const loop: NexumCodingLoop = {
    async run(input) {
      await runtime.sessions.setStatus(input.sessionID, "running")
      if (input.sessionID !== parentSessionID) {
        while (!childCancelled) await new Promise((resolve) => setTimeout(resolve, 1))
        return (await runtime.sessions.get(input.sessionID))!
      }
      await runtime.subagentCoordinator.spawn({ parentSessionID, name: "scanner", text: "扫描目录", mode: "one_shot" })
      parentStarted()
      while (!parentCancelled) await new Promise((resolve) => setTimeout(resolve, 1))
      return (await runtime.sessions.get(input.sessionID))!
    },
    async cancel(sessionID) {
      if (sessionID === parentSessionID) parentCancelled = true
      else childCancelled = true
      return runtime.sessions.setStatus(sessionID, "cancelled")
    },
  }
  runtime = createEmbeddedRuntime({ codingLoop: loop })
  const parent = await runtime.sessions.create({ directory: "/tmp", goalMode: true })
  parentSessionID = parent.sessionID
  const prompt = runtime.prompt({ sessionID: parent.sessionID, text: "开始" })
  await started

  await expect(runtime.cancel(parent.sessionID)).resolves.toMatchObject({ status: "cancelled" })
  await expect(prompt).resolves.toMatchObject({ status: "cancelled" })
  await expect(runtime.subagentCoordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "cancelled", activityState: "closed", failureCode: "parent_cancelled" },
  ])
})

test("passes the Runtime default Agent mode to new Sessions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-runtime-mode-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ defaultAgentMode: "plan" })

  const planned = await runtime.sessions.create({ directory })
  const built = await runtime.sessions.create({ directory, mode: "build" })

  expect(planned.mode).toBe("plan")
  expect(built.mode).toBe("build")
  await runtime.close()
})

test("uses Session Goal mode for the default permission broker", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-runtime-goal-mode-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime()
  const session = await runtime.sessions.create({ directory })

  await runtime.sessions.setGoalMode(session.sessionID, true)

  await expect(runtime.permissionBroker.evaluate({
    sessionID: session.sessionID,
    toolName: "read",
    action: "read",
    resource: join(directory, "README.md"),
    input: {},
  })).resolves.toBe("allow")
  await expect(runtime.permissionBroker.list(session.sessionID)).resolves.toEqual([])
  await runtime.close()
})

test("settles pending Questions when Session Goal mode is enabled", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-runtime-goal-question-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime()
  const session = await runtime.sessions.create({ directory })
  const pending = runtime.questionPort.ask({
    id: "runtime-goal-question",
    sessionID: session.sessionID,
    toolCallID: "call-runtime-goal-question",
    questions: [{
      header: "目录",
      question: "选择目录",
      options: [
        { label: "src", description: "源代码" },
        { label: "app", description: "推荐" },
      ],
    }],
  })

  await Bun.sleep(0)
  await expect(runtime.questionPort.list(session.sessionID)).resolves.toHaveLength(1)
  await runtime.sessions.setGoalMode(session.sessionID, true)

  await expect(pending).resolves.toEqual({
    ok: true,
    output: JSON.stringify({ requestID: "runtime-goal-question", answers: [["app"]] }),
  })
  await expect(runtime.questionPort.list(session.sessionID)).resolves.toEqual([])
  await runtime.close()
})

test("captures Runtime locale changes only in new Sessions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-runtime-locale-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ locale: "en-US" })

  const english = await runtime.sessions.create({ directory })
  await runtime.localeStore.set("ja-JP")
  const japanese = await runtime.sessions.create({ directory })

  expect(english.promptProfile?.locale).toBe("en-US")
  expect(japanese.promptProfile?.locale).toBe("ja-JP")
  expect((await runtime.sessions.get(english.sessionID))?.promptProfile?.locale).toBe("en-US")
  await runtime.close()
})

test("uses an injected persistence composition for embedded runtime stores", async () => {
  const persistence = createMemoryPersistence()
  const runtime = createEmbeddedRuntime({ persistence })

  expect(runtime.sessionService).toBeDefined()
  expect(runtime.messageStore).toBe(persistence.messageStore)
  expect(runtime.interactionStore).toBe(persistence.interactionStore)
  if (runtime.notificationStore !== persistence.notificationStore) throw new Error("notification store injection was not preserved")
  expect(runtime.notificationService).toBeDefined()
  expect(runtime.eventHub).toBeDefined()
  expect(runtime.modelConfig).toBe(persistence.modelConfig)
  expect(runtime.sessionSkillRuntime).toBeDefined()
  await runtime.close()
})

test("composes a provider catalog without changing the coding loop", async () => {
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credential: "super-secret-value",
  })
  const runtime = createEmbeddedRuntime({ modelConfig })

  expect((await runtime.providerCatalog.list()).providers[0]?.models[0]?.modelID).toBe("coding-model")
  expect(JSON.stringify(await runtime.providerCatalog.list())).not.toContain("super-secret-value")
  await runtime.close()
})

test("captures model identity metadata and invalidates a snapshot after digest changes", async () => {
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({
    adapterID: "custom-adapter",
    presetID: "builtin-preset",
    kind: "multimodal",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credential: "snapshot-secret",
  })
  const snapshots = createNexumModelSnapshotPort(modelConfig)
  const snapshot = await snapshots.capture()
  expect(snapshot).toBeDefined()

  expect(snapshot).toEqual({
    modelID: "default",
    adapterID: "custom-adapter",
    presetID: "builtin-preset",
    protocol: "chat-completions",
    kind: "multimodal",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
    configDigest: expect.stringMatching(/^sha256:/),
  })
  expect(JSON.stringify(snapshot)).not.toContain("snapshot-secret")
  const legacySnapshot = {
    ...snapshot!,
    configDigest: `sha256:${createHash("sha256").update(JSON.stringify({
      id: "default",
      protocol: "chat-completions",
      kind: "multimodal",
      capabilities: ["text", "vision"],
      baseUrl: "https://model.example.com/v1",
      model: "coding-model",
    })).digest("hex")}`,
  }
  await expect(snapshots.resolve(legacySnapshot)).resolves.toEqual({ available: true })

  await modelConfig.update({
    adapterID: "custom-adapter",
    presetID: "replacement-preset",
    kind: "multimodal",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credential: "snapshot-secret",
  })

  await expect(snapshots.resolve(snapshot!)).resolves.toEqual({ available: false })
})

test("captures context limits from the selected adapter preset", async () => {
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({
    adapterID: "capacity-adapter",
    presetID: "capacity-preset",
    protocol: "capacity-protocol",
    baseUrl: "https://model.example.com/v1",
    model: "capacity-model",
  })
  const protocolRegistry = createNexumModelProtocolRegistry({ protocols: [{
    id: "capacity-protocol",
    createModelPort: () => ({ async *prompt() { yield { type: "completed" } } }),
  }] })
  const adapterRegistry = createNexumModelAdapterRegistry({
    protocolRegistry,
    adapters: [{
      id: "capacity-adapter",
      protocols: ["capacity-protocol"],
      presets: [{
        id: "capacity-preset",
        adapterID: "capacity-adapter",
        protocol: "capacity-protocol",
        baseUrl: "https://model.example.com/v1",
        model: "capacity-model",
        modelType: "text-generation",
        inputModalities: ["text"],
        outputModalities: ["text"],
        capabilities: ["text", "streaming"],
        credentialRequired: false,
        contextWindow: 16_000,
        maxOutputTokens: 4_000,
      }],
      createModelPort: () => ({ async *prompt() { yield { type: "completed" } } }),
    }],
  })

  const snapshot = await createNexumModelSnapshotPort(modelConfig, adapterRegistry).capture()

  expect(snapshot).toMatchObject({ contextWindow: 16_000, maxOutputTokens: 4_000 })
})

test("routes the configured coding loop through its registered protocol", async () => {
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({ baseUrl: "https://protocol.example.com", model: "protocol-model", protocol: "test-protocol" })
  let calls = 0
  const runtime = createEmbeddedRuntime({
    modelConfig,
    modelProtocolRegistry: createNexumModelProtocolRegistry({
      protocols: [{
        id: "test-protocol",
        createModelPort: () => ({
          async *prompt() {
            calls += 1
            yield { type: "text", content: "协议响应" }
            yield { type: "completed" }
          },
        }),
      }],
    }),
  })
  const session = await runtime.sessions.create({ directory: "/tmp" })

  await expect(runtime.prompt({ sessionID: session.sessionID, text: "调用协议" })).resolves.toMatchObject({ status: "completed" })
  expect(calls).toBe(1)
  await runtime.close()
})

test("routes the configured model through an explicit adapter registry", async () => {
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({
    adapterID: "custom-adapter",
    presetID: "custom-preset",
    protocol: "custom-protocol",
    baseUrl: "https://custom.example.com",
    model: "custom-model",
  })
  const protocolRegistry = createNexumModelProtocolRegistry({
    protocols: [{
      id: "custom-protocol",
      createModelPort: () => ({
        async *prompt() {
          yield { type: "text", content: "custom response" }
          yield { type: "completed" }
        },
      }),
    }],
  })
  let selectedAdapter = ""
  const adapterRegistry = createNexumModelAdapterRegistry({
    protocolRegistry,
    adapters: [{
      id: "custom-adapter",
      protocols: ["custom-protocol"],
      presets: [{
        id: "custom-preset",
        adapterID: "custom-adapter",
        protocol: "custom-protocol",
        baseUrl: "https://custom.example.com",
        model: "custom-model",
        modelType: "text-generation",
        inputModalities: ["text"],
        outputModalities: ["text"],
        capabilities: ["text"],
        credentialRequired: false,
      }],
      createModelPort(input) {
        selectedAdapter = input.preset.adapterID
        return input.protocol.createModelPort(input)
      },
    }],
  })
  const runtime = createEmbeddedRuntime({ modelConfig, modelProtocolRegistry: protocolRegistry, modelAdapterRegistry: adapterRegistry })
  const session = await runtime.sessions.create({ directory: "/tmp" })

  await expect(runtime.prompt({ sessionID: session.sessionID, text: "调用自定义适配器" })).resolves.toMatchObject({ status: "completed" })
  expect(selectedAdapter).toBe("custom-adapter")
  await runtime.close()
})

test("exposes injected local JS functions through the Runtime tool contract", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-local-function-runtime-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({
    localFunctions: [{
      providerID: "runtime-tools",
      providerName: "Runtime Tools",
      functions: [{
        name: "echo",
        description: "Echo input",
        parameters: { type: "object", required: ["value"], properties: { value: { type: "string" } } },
        execute: async (input, context) => ({ value: input.value, sessionID: context.sessionID }),
      }],
    }],
  })
  const session = await runtime.sessions.create({ directory })

  expect(runtime.localFunctions.names).toEqual(["local__runtime_tools__echo"])
  await expect(runtime.localFunctions.execute(normalizeNexumToolRequest(
    session.sessionID,
    "local__runtime_tools__echo",
    { value: "hello" },
  ))).resolves.toEqual({ ok: true, output: JSON.stringify({ value: "hello", sessionID: session.sessionID }) })
  await runtime.close()
})

test("local host refuses paths outside the session directory", async () => {
  const host = createLocalHostAdapter()
  const result = await host.readText({ directory: "/tmp/nexum", path: "../outside.txt" })
  expect(result).toEqual({ ok: false, output: "工具资源必须位于 Session 工作目录内" })
})

test("injects a Sandbox Host policy into the built-in tool registry", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sandbox-runtime-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory })
  const registry = createNexumToolRegistry({ sessions, sandbox: { allowedActions: ["read"] } })

  await expect(
    registry.port.execute({
      sessionID: session.sessionID,
      toolName: "shell",
      action: "shell",
      resource: "echo blocked",
      input: { command: "echo blocked" },
    }),
  ).resolves.toEqual({ ok: false, output: "Sandbox 禁止执行 shell 操作" })
})

test("tool registry fallback shell settles a hanging command", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-registry-shell-"))
  directories.push(directory)
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory })
  const registry = createNexumToolRegistry({ sessions, shellTimeoutMs: 20, shellCleanupTimeoutMs: 20 })

  const result = await registry.port.execute({
    sessionID: session.sessionID,
    toolName: "shell",
    action: "shell",
    resource: "sleep 30 & wait",
    input: { command: "sleep 30 & wait" },
  })

  expect(result).toMatchObject({ ok: false, errorCode: "timeout", status: "timeout" })
})

test("creates a file-backed local runtime", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-local-"))
  directories.push(directory)
  const runtime = createLocalRuntime({ dataDirectory: join(directory, ".nexum") })
  expect(runtime.eventHub).toBeDefined()
  expect(runtime.sessionService).toBeDefined()
  await runtime.close()
})

test("restores the global locale across local Runtime restarts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-local-locale-"))
  directories.push(directory)
  const dataDirectory = join(directory, ".nexum")
  const first = createLocalRuntime({ dataDirectory, locale: "en-US" })
  const original = await first.sessions.create({ directory })
  await first.localeStore.set("en-US")
  await first.close()

  const second = createLocalRuntime({ dataDirectory, locale: "ja-JP" })
  const restored = await second.sessions.create({ directory })

  expect((await second.localeStore.get())).toBe("en-US")
  expect(original.promptProfile?.locale).toBe("en-US")
  expect(restored.promptProfile?.locale).toBe("en-US")
  await second.close()
})

test("creates a SQLite-backed runtime that closes its database", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-runtime-"))
  directories.push(directory)
  const databasePath = join(directory, "nexum.db")
  const runtime = await createSqliteRuntime({ databasePath })
  await access(databasePath)
  await runtime.close()
  expect(runtime.status()).toBe("closed")
})

test("attaches the MCP Runtime to SQLite persistence", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-mcp-runtime-"))
  directories.push(directory)
  const runtime = await createSqliteRuntime({
    databasePath: join(directory, "nexum.db"),
    mcpConnector: { connect: async () => createConnection() },
  })

  expect(runtime.mcp).toBeDefined()
  expect(runtime.mcpRuntime).toBeDefined()
  if (!runtime.mcpRuntime || !runtime.mcpConfigStore) throw new Error("SQLite MCP Runtime 未初始化")
  await runtime.mcpReady
  await runtime.mcpRuntime.registerGlobal({ id: "context7", name: "Context7", url: "https://mcp.context7.com/mcp" })

  await expect(runtime.mcpConfigStore.get("context7")).resolves.toMatchObject({ id: "context7", name: "Context7" })
  await expect(runtime.mcp?.listServers()).resolves.toMatchObject([{ id: "context7" }])
  await runtime.close()
})

test("restores MCP configurations and starts enabled connections in the background", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-local-mcp-"))
  directories.push(directory)
  const configs = createInMemoryMcpServerConfigStore()
  await configs.save({ id: "enabled", name: "Enabled MCP", url: "https://enabled.example.test/mcp" })
  await configs.save({ id: "disabled", name: "Disabled MCP", url: "https://disabled.example.test/mcp", disabled: true })
  let calls = 0
  const runtime = createLocalRuntime({
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: configs,
    mcpConnector: {
      async connect() {
        calls += 1
        return createConnection()
      },
    },
  })
  const mcp = runtime.mcp
  if (!mcp || !runtime.mcpReady) throw new Error("Local runtime MCP 未初始化")

  await runtime.mcpReady

  await Bun.sleep(0)
  await expect(mcp.listServers()).resolves.toMatchObject([
    { id: "disabled", status: "disabled" },
    { id: "enabled", status: "connected" },
  ])
  expect(calls).toBe(1)
  await runtime.close()
})

test("persists initial stdio MCP configurations idempotently", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-initial-stdio-mcp-"))
  directories.push(directory)
  const configs = createInMemoryMcpServerConfigStore()
  const seen: string[] = []
  const options = {
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: configs,
    mcpServers: [{
      id: "local-tools",
      name: "Local Tools",
      transport: "stdio" as const,
      command: process.execPath,
      args: ["fixture.mjs"],
      cwd: directory,
      env: { FIXTURE_MODE: "test" },
    }],
    mcpConnector: {
      async connect(config: { id: string; transport?: string }) {
        seen.push(`${config.id}:${config.transport}`)
        return createConnection()
      },
    },
  }
  const first = createLocalRuntime(options)
  await first.mcpReady
  await first.close()

  const second = createLocalRuntime(options)
  await second.mcpReady

  await expect(configs.get("local-tools")).resolves.toMatchObject({
    transport: "stdio",
    command: process.execPath,
    args: ["fixture.mjs"],
    env: { FIXTURE_MODE: "test" },
  })
  expect(seen).toEqual(["local-tools:stdio", "local-tools:stdio"])
  await second.close()
})

test("rejects conflicting initial MCP configuration instead of overwriting persisted data", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-conflicting-mcp-"))
  directories.push(directory)
  const configs = createInMemoryMcpServerConfigStore()
  await configs.save({ transport: "stdio", id: "local-tools", name: "Local Tools", command: "node", args: ["old.mjs"] })
  const runtime = createLocalRuntime({
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: configs,
    mcpServers: [{ transport: "stdio", id: "local-tools", name: "Local Tools", command: "node", args: ["new.mjs"] }],
  })

  await expect(runtime.mcpReady).rejects.toThrow("MCP Server 配置冲突")
  await expect(configs.get("local-tools")).resolves.toMatchObject({ args: ["old.mjs"] })
  await runtime.close()
})

test("keeps an empty MCP configuration path network-free", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-empty-mcp-"))
  directories.push(directory)
  let calls = 0
  const runtime = createLocalRuntime({
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: createInMemoryMcpServerConfigStore(),
    mcpConnector: {
      async connect() {
        calls += 1
        return createConnection()
      },
    },
  })
  const mcp = runtime.mcp
  if (!mcp || !runtime.mcpReady) throw new Error("Local runtime MCP 未初始化")

  await runtime.mcpReady

  await expect(mcp.listServers()).resolves.toEqual([])
  expect(calls).toBe(0)
  await runtime.close()
})

test("closes MCP startup retries with the local runtime", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-mcp-close-"))
  directories.push(directory)
  const configs = createInMemoryMcpServerConfigStore()
  await configs.save({ id: "flaky", name: "Flaky MCP", url: "https://flaky.example.test/mcp" })
  let calls = 0
  const runtime = createLocalRuntime({
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: configs,
    mcpConnector: {
      async connect() {
        calls += 1
        throw new Error("temporary network failure")
      },
    },
  })
  const mcp = runtime.mcp
  if (!mcp || !runtime.mcpReady) throw new Error("Local runtime MCP 未初始化")

  await runtime.mcpReady
  await Bun.sleep(20)
  await runtime.close()
  await Bun.sleep(400)

  expect(calls).toBe(1)
  await expect(mcp.listServers()).resolves.toMatchObject([{ id: "flaky", status: "disabled" }])
})

test("cancels MCP configuration restoration when the runtime closes first", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-mcp-restore-close-"))
  directories.push(directory)
  let release: (() => void) | undefined
  const configs = createInMemoryMcpServerConfigStore()
  await configs.save({ id: "late", name: "Late MCP", url: "https://late.example.test/mcp" })
  const delayedConfigs: McpServerConfigStore = {
    ...configs,
    list: () => new Promise((resolve) => {
      release = () => void configs.list().then(resolve)
    }),
  }
  const runtime = createLocalRuntime({ dataDirectory: join(directory, ".nexum"), mcpConfigStore: delayedConfigs })

  await runtime.close()
  release?.()

  await expect(runtime.mcpReady).resolves.toBeUndefined()
  expect(await runtime.mcp?.listServers()).toEqual([])
})

test("persists global MCP registrations and cleans session registrations on delete", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-scoped-mcp-"))
  directories.push(directory)
  const configs = createInMemoryMcpServerConfigStore()
  let closed = 0
  const transports: string[] = []
  const connector = {
    async connect(config: { readonly transport?: string }) {
      transports.push(config.transport ?? "http")
      return { ...createConnection(), close: async () => { closed += 1 } }
    },
  }
  const options = {
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: configs,
    mcpConnector: connector,
  }
  const first = createLocalRuntime(options)
  await first.mcpReady
  const session = await first.sessions.create({ directory })
  if (!first.mcp || !first.mcpRuntime) throw new Error("Scoped MCP Runtime 未初始化")

  await first.mcpRuntime.registerGlobal({ id: "global", name: "Global MCP", url: "https://global.example.test/mcp" })
  await first.mcpRuntime.registerSession(session.sessionID, {
    id: "session", name: "Session MCP", transport: "stdio", command: "bun", args: ["session-server.ts"],
  })
  await Bun.sleep(0)

  await expect(configs.list()).resolves.toMatchObject([{ id: "global", name: "Global MCP" }])
  await expect(first.mcp.listServers({ sessionID: session.sessionID })).resolves.toHaveLength(2)
  expect(transports).toEqual(["http", "stdio"])
  await first.sessions.delete(session.sessionID)
  await expect(first.mcp.listServers()).resolves.toMatchObject([{ id: "global" }])
  expect(closed).toBe(1)
  await first.close()

  const second = createLocalRuntime(options)
  await second.mcpReady
  await expect(second.mcp?.listServers()).resolves.toMatchObject([{ id: "global" }])
  await second.close()
})

test("persists Global MCP disable state without persisting Session disable state", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-scoped-mcp-disable-"))
  directories.push(directory)
  const configs = createInMemoryMcpServerConfigStore()
  const runtime = createLocalRuntime({
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: configs,
    mcpConnector: { connect: async () => createConnection() },
  })
  await runtime.mcpReady
  const session = await runtime.sessions.create({ directory })
  if (!runtime.mcp || !runtime.mcpRuntime) throw new Error("MCP Runtime 未初始化")

  await runtime.mcpRuntime.registerGlobal({ id: "global", name: "Global MCP", url: "https://global.example.test/mcp" })
  await runtime.mcpRuntime.registerSession(session.sessionID, {
    id: "session", name: "Session MCP", transport: "stdio", command: "bun", args: ["session-server.ts"],
  })
  await runtime.mcpRuntime.setDisabled("global", undefined, true)
  await runtime.mcpRuntime.setDisabled("session", { kind: "session", sessionID: session.sessionID }, true)

  await expect(configs.get("global")).resolves.toMatchObject({ disabled: true, scope: { kind: "global" } })
  await expect(runtime.mcp.listServers()).resolves.toMatchObject([
    { id: "global", status: "disabled" },
    { id: "session", status: "disabled" },
  ])
  await expect(runtime.mcp.listServers({ sessionID: session.sessionID })).resolves.toMatchObject([
    { id: "global", status: "disabled" },
    { id: "session", status: "disabled" },
  ])
  await runtime.close()
})

test("cancels Session MCP retries when the Session is deleted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-session-mcp-retry-"))
  directories.push(directory)
  let calls = 0
  const runtime = createLocalRuntime({
    dataDirectory: join(directory, ".nexum"),
    mcpConfigStore: createInMemoryMcpServerConfigStore(),
    mcpConnector: {
      async connect() {
        calls += 1
        throw new Error("temporary network failure")
      },
    },
  })
  await runtime.mcpReady
  const session = await runtime.sessions.create({ directory })
  if (!runtime.mcpRuntime) throw new Error("Session MCP Runtime 未初始化")

  await runtime.mcpRuntime.registerSession(session.sessionID, {
    id: "flaky-session", name: "Flaky Session MCP", url: "https://session.example.test/mcp",
  })
  await Bun.sleep(20)
  await runtime.sessions.delete(session.sessionID)
  await Bun.sleep(400)

  expect(calls).toBe(1)
  await expect(runtime.mcp?.listServers()).resolves.toEqual([])
  await runtime.close()
})

test("persists Skill registrations in the local runtime data directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-local-skill-"))
  directories.push(directory)
  const skillRoot = join(directory, "metric-view-lifecycle")
  const dataDirectory = join(directory, ".nexum")
  await mkdir(skillRoot, { recursive: true })
  await writeFile(join(skillRoot, "SKILL.md"), "---\nname: metric-view-lifecycle\ndescription: test\n---\n")

  const first = createLocalRuntime({ dataDirectory, skillRoot: join(dataDirectory, "managed-skills") })
  await expect(first.skillRegistry.register(skillRoot)).resolves.toMatchObject({ id: "metric-view-lifecycle", status: "ready" })
  await first.close()

  const second = createLocalRuntime({ dataDirectory, skillRoot: join(dataDirectory, "managed-skills") })
  await second.skillRegistry.refresh()
  await expect(second.skillRegistry.list()).resolves.toMatchObject([{ id: "metric-view-lifecycle", status: "ready" }])
  await second.close()
})

test("persists and resets the default role prompt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-role-prompt-"))
  directories.push(directory)
  const filePath = join(directory, "role-prompt.json")
  const first = createFileRolePromptStore({ filePath })

  await expect(first.get()).resolves.toMatchObject({ source: "default" })
  await expect(first.update("思考过程和回答都使用中文。"))
    .resolves.toMatchObject({ prompt: "思考过程和回答都使用中文。", source: "custom" })
  await expect(first.update("  保留原始空格。  ")).resolves.toMatchObject({ prompt: "  保留原始空格。  " })
  await expect(first.update("   ")).rejects.toThrow("不能为空")

  const reopened = createFileRolePromptStore({ filePath })
  await expect(reopened.get()).resolves.toMatchObject({ prompt: "  保留原始空格。  ", source: "custom" })
  await expect(reopened.reset()).resolves.toMatchObject({ source: "default" })
  await expect(createFileRolePromptStore({ filePath }).get()).resolves.toMatchObject({ source: "default" })
})

test("persists memory through the local runtime and maps optional MCP resources", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-memory-"))
  directories.push(directory)
  const memory = createFileMemory({ filePath: join(directory, "memory.json") })
  await memory.upsert({ id: "one", namespace: "session", content: "remember this" })
  const reopened = createFileMemory({ filePath: join(directory, "memory.json") })
  expect(await reopened.search({ text: "remember" })).toHaveLength(1)

  const mcp = createHttpMcpAdapter({
    server: { id: "server", name: "Test MCP", status: "available" },
    transport: {
      async request(method) {
        if (method === "tools/list") return { tools: [{ name: "search" }] }
        if (method === "resources/list") return { resources: [{ uri: "file://one", name: "one" }] }
        if (method === "prompts/list") return { prompts: [{ name: "summarize" }] }
        return { content: [{ type: "text", text: "ok" }] }
      },
    },
  })
  expect(await mcp.listTools("server")).toEqual([{ name: "search" }])
  expect(await mcp.listResources("server")).toEqual([{ uri: "file://one", name: "one" }])
  expect(await mcp.listPrompts("server")).toEqual([{ name: "summarize" }])
  expect(await mcp.callTool({ serverID: "server", toolName: "search", input: {} })).toMatchObject({ ok: true })
})

test("streams reasoning deltas before visible text", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example/v1", model: "reasoning-model", credential: "secret" })
  const model = createOpenAICompatibleModelPort({
    config,
    fetch: async () =>
      new Response(
        [
          'data: {"choices":[{"delta":{"reasoning_content":"先检查环境。"}}]}',
          'data: {"choices":[{"delta":{"content":"开始执行。"}}]}',
          'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
          "data: [DONE]",
          "",
        ].join("\n\n"),
        { headers: { "content-type": "text/event-stream" } },
      ),
  })

  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "开始" })) chunks.push(chunk)

  expect(chunks).toEqual([
    { type: "reasoning", reasoningContent: "先检查环境。" },
    { type: "text", content: "开始执行。" },
    { type: "completed", finishReason: "stop" },
  ])
})

async function waitForRuntimeSubagentStatus(
  runtime: ReturnType<typeof createEmbeddedRuntime>,
  childSessionID: string,
  status: "running" | "completed",
): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if ((await runtime.subagentCoordinator.get(childSessionID))?.status === status) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error(`子代理未进入 ${status}`)
}

async function waitForRuntimeSettlementStatus(
  runtime: ReturnType<typeof createEmbeddedRuntime>,
  childSessionID: string,
  status: "pending" | "started" | "completed",
): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if ((await runtime.subagentCoordinator.get(childSessionID))?.settlement?.continuationStatus === status) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error(`子代理结算未进入 ${status}`)
}

function createConnection(): McpConnection {
  return {
    listTools: async () => [],
    listResources: async () => [],
    listPrompts: async () => [],
    callTool: async () => ({ ok: true, output: "ok" }),
    close: async () => {},
  }
}
