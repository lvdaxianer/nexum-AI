import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import type { NexumPluginModelInput } from "@nexum/application"
import {
  createEmbeddedRuntime,
  createNexumPluginRegistry,
  createNexumPluginRuntime,
} from "@nexum/application"
import type { ModelPort } from "@nexum/core"
import {
  formatRequirementOrchestrationPrompt,
  parseRequirementOrchestrationResponse,
  parseRequirementOrchestrationResult,
} from "../src/requirement-orchestration/schema.ts"
import {
  createRequirementOrchestrationPluginSource,
  requirementOrchestrationPlugin,
} from "../src/requirement-orchestration/index.ts"
import { REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT } from "../src/requirement-orchestration/constants.ts"

const result = {
  version: "1" as const,
  shouldDecompose: true,
  complexity: "high" as const,
  summary: "实现一个跨模块的复杂系统",
  goals: ["完成可运行系统"],
  constraints: ["不破坏现有模块边界"],
  assumptions: ["已有基础运行时"],
  deliverables: ["代码", "测试"],
  tasks: [{
    id: "task-1",
    title: "设计核心模块",
    description: "确定模块边界和接口",
    dependsOn: [],
    parallelizable: false,
    inputs: ["需求"],
    outputs: ["设计方案"],
    acceptanceCriteria: ["接口可被测试"],
    priority: "high" as const,
  }],
  risks: ["需求可能继续变化"],
  missingInformation: [],
  executionPrompt: "请先完成核心模块设计，再实现代码和测试。",
  delegationStrategy: "parallel-by-domain" as const,
  delegations: [{
    id: "backend-agent",
    name: "后端 Agent",
    mission: "实现核心后端模块",
    taskIDs: ["task-1"],
    scope: ["packages/backend"],
    dependsOn: [],
    deliverables: ["后端代码", "测试"],
    acceptanceCriteria: ["接口可被测试"],
  }],
}

test("validates a complete requirement orchestration result", () => {
  expect(parseRequirementOrchestrationResult(result)).toEqual(result)
})

test("accepts a thirty-delegation orchestration result", () => {
  const tasks = Array.from({ length: 30 }, (_, index) => ({
    ...result.tasks[0]!,
    id: `task-${index + 1}`,
    title: `独立任务 ${index + 1}`,
  }))
  const delegations = tasks.map((task, index) => ({
    ...result.delegations[0]!,
    id: `delegation-${index + 1}`,
    name: `子代理 ${index + 1}`,
    taskIDs: [task.id],
  }))

  expect(parseRequirementOrchestrationResult({ ...result, tasks, delegations })).toMatchObject({
    tasks: { length: 30 },
    delegations: { length: 30 },
  })
})

test("rejects invalid task dependencies", () => {
  expect(() => parseRequirementOrchestrationResult({
    ...result,
    tasks: [{ ...result.tasks[0], dependsOn: ["missing-task"] }],
  })).toThrow("任务依赖不存在")
})

test("rejects cyclic task dependencies", () => {
  expect(() => parseRequirementOrchestrationResult({
    ...result,
    tasks: [
      { ...result.tasks[0], dependsOn: ["task-2"] },
      { ...result.tasks[0], id: "task-2", dependsOn: ["task-1"] },
    ],
  })).toThrow("任务依赖形成循环")
})

test("rejects delegation plans that reference unknown tasks", () => {
  expect(() => parseRequirementOrchestrationResult({
    ...result,
    delegations: [{ ...result.delegations[0], taskIDs: ["missing-task"] }],
  })).toThrow("委派计划引用的任务不存在")
})

test("rejects decomposed results without actionable deliverables", () => {
  expect(() => parseRequirementOrchestrationResult({
    ...result,
    tasks: [{ ...result.tasks[0], outputs: [] }],
  })).toThrow("输出和验收标准")
  expect(() => parseRequirementOrchestrationResult({
    ...result,
    delegations: [{ ...result.delegations[0], deliverables: [] }],
  })).toThrow("工作范围、交付物和验收标准")
})

test("rejects decomposed results with uncovered tasks", () => {
  expect(() => parseRequirementOrchestrationResult({
    ...result,
    tasks: [
      result.tasks[0],
      { ...result.tasks[0], id: "task-2", title: "未委派任务" },
    ],
  })).toThrow("覆盖")
})

test("parses fenced JSON returned by the orchestration model", () => {
  const response = ["```json", JSON.stringify(result), "```"].join("\n")
  expect(parseRequirementOrchestrationResponse(response)).toEqual(result)
})

test("parses JSON wrapped in short model reasoning", () => {
  const response = `我已完成分析：${JSON.stringify(result)}\n以上为结构化结果。`
  expect(parseRequirementOrchestrationResponse(response)).toEqual(result)
})

test("formats only actionable orchestration context for the main model", () => {
  const prompt = formatRequirementOrchestrationPrompt(result)

  expect(prompt).toContain("任务复杂度：高")
  expect(prompt).toContain("分析假设")
  expect(prompt).toContain("task-1")
  expect(prompt).toContain("验收：接口可被测试")
  expect(prompt).toContain("SubAgent 编排指令")
  expect(prompt).toContain("计划规模：1 个 SubAgent")
  expect(prompt).toContain("未全部完成不得结束目标")
  expect(prompt).toContain("backend-agent")
  expect(prompt).toContain("Runtime 编排执行器将按以上 plan 调度委派")
  expect(prompt).toContain("当前消息只用于说明计划")
  expect(prompt).not.toContain("主模型必须根据以上编排启动 SubAgent")
  expect(prompt).not.toContain("启动前将每个委派")
  expect(REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT).toContain("供 Runtime 编排执行器消费")
  expect(REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT).toContain("当前只负责分析和交接")
  expect(REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT).toContain("恰好 30 个不同的 task 和 30 个 delegation")
  expect(REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT).toContain("禁止用重复、占位")
  expect(REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT).not.toContain("主模型会执行")
  expect(prompt).toContain("请先完成核心模块设计")
  expect(prompt).not.toContain("undefined")
})

test("returns as soon as a complete valid plan is streamed", async () => {
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  let aborted = false
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: {
      model: {
        async *stream(input: NexumPluginModelInput) {
          input.signal?.addEventListener("abort", () => { aborted = true }, { once: true })
          yield { type: "text", content: JSON.stringify(result) }
          await Bun.sleep(200)
          yield { type: "completed" }
        },
        complete: async () => ({ text: JSON.stringify(result) }),
      },
    },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  const startedAt = Date.now()
  const output = await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "实现一个跨模块的复杂系统",
  }) as { orchestrationPlan?: unknown }

  expect(output.orchestrationPlan).toBeDefined()
  expect(Date.now() - startedAt).toBeLessThan(150)
  expect(aborted).toBe(true)
})

test("accepts a completed structured plan emitted in the reasoning channel", async () => {
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  let completeCalls = 0
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: {
      model: {
        async *stream() {
          yield { type: "reasoning", content: JSON.stringify(result) }
          yield { type: "completed" }
        },
        async complete() {
          completeCalls += 1
          return { text: JSON.stringify(result) }
        },
      },
    },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  const output = await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "实现一个跨模块的复杂系统",
  }) as { orchestrationPlan?: unknown }

  expect(output.orchestrationPlan).toBeDefined()
  expect(completeCalls).toBe(0)
})

test("rebuilds continuation context from the original requirement after a child settlement", async () => {
  const calls: Array<{ messages: readonly { role: string; content?: string }[] }> = []
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: {
      model: {
        async *stream() {
          yield { type: "completed" }
        },
        async complete(input: NexumPluginModelInput) {
          calls.push(input)
          return { text: JSON.stringify(result) }
        },
      },
    },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  const output = await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-2",
    text: "子代理「audit-C01」已完成。",
    messages: [
      { role: "user", content: "实现一个跨模块的复杂系统" },
      { role: "user", source: "runtime", sourceID: "runtime:subagent-settlement:result-1", content: "子代理「audit-C01」已完成。" },
    ],
  }) as { runtimeMessages: readonly { content?: string }[]; orchestrationPlan?: unknown }

  expect(calls).toHaveLength(0)
  expect(output.runtimeMessages[0]?.content).toContain("这是 Runtime 自动唤醒的子任务结算续跑")
  expect(output.runtimeMessages[0]?.content).toContain("只继续调度尚未完成的任务")
  expect(output.runtimeMessages[0]?.content).toContain("没有提交、没有交付物或验收证据时，一律视为未完成")
  expect(output.runtimeMessages[0]?.content).toContain("不能回复无需拆解")
  expect(output.orchestrationPlan).toBeUndefined()
})

test("does not re-analyze a settlement continuation after the projection is no longer the last message", async () => {
  let calls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: {
      model: {
        async *stream() {
          calls += 1
          yield { type: "completed" }
        },
        complete: async () => {
          calls += 1
          return { text: JSON.stringify(result) }
        },
      },
    },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  const output = await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-3",
    continuation: true,
    text: "子代理结算进度：已结算 2，完成 2，失败 0，取消/停止 0，进行中 0。",
    messages: [
      { role: "user", content: "实现一个跨模块的复杂系统" },
      { role: "user", source: "runtime", sourceID: "runtime:subagent-settlement:session-1", content: "子代理结算进度：已结算 2" },
      { role: "assistant", content: "我会继续处理下一批任务。" },
    ],
  }) as { runtimeMessages: readonly { content?: string }[]; orchestrationPlan?: unknown }

  expect(calls).toBe(0)
  expect(output.runtimeMessages[0]?.content).toContain("这是 Runtime 自动唤醒的子任务结算续跑")
  expect(output.orchestrationPlan).toBeUndefined()
})

test("does not create a second plan while a persisted plan is active", async () => {
  let calls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: {
      model: {
        async *stream() {
          yield { type: "completed" }
        },
        async complete() {
          calls += 1
          return { text: JSON.stringify(result) }
        },
      },
    },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  const output = await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-2",
    text: "继续处理新的前端交互问题",
    orchestration: {
      active: true,
      planID: "plan-existing",
      state: "waiting_children",
      completedDelegations: 8,
      totalDelegations: 30,
    },
    messages: [{ role: "user", content: "继续处理新的前端交互问题" }],
  }) as { runtimeMessages: readonly { content?: string }[]; orchestrationPlan?: unknown }

  expect(calls).toBe(0)
  expect(output.orchestrationPlan).toBeUndefined()
  expect(output.runtimeMessages[0]?.content).toContain("plan-existing")
  expect(output.runtimeMessages[0]?.content).toContain("8/30")
})

test("analyzes the prompt and returns a non-persistent runtime message", async () => {
  const calls: Array<{ purpose: string; messages: readonly { role: string; content?: string }[] }> = []
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: {
      model: {
        async *stream(input: NexumPluginModelInput) {
          calls.push(input)
          yield { type: "text", content: JSON.stringify(result) }
          yield { type: "completed" }
        },
        async complete(input: NexumPluginModelInput) {
          calls.push(input)
          return { text: JSON.stringify(result) }
        },
      },
    },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }
  const output = await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "实现一个跨模块的复杂系统",
    messages: [{ role: "user", content: "实现一个跨模块的复杂系统" }],
  }) as { runtimeMessages: readonly { role: string; sourceID?: string; content?: string }[] }

  expect(calls[0]?.purpose).toBe("requirement-orchestration")
  expect(calls[0]?.messages).toHaveLength(2)
  expect(output.runtimeMessages[0]?.sourceID).toBe("runtime:plugin:requirement-orchestration")
  expect(output.runtimeMessages[0]?.content).toContain("task-1")
})

test("returns a typed orchestration plan with the runtime message", async () => {
  const runtime = createNexumPluginRuntime({
    registry: createNexumPluginRegistry({ source: createRequirementOrchestrationPluginSource() }),
    automaticLoopPluginIDs: ["requirement-orchestration"],
    model: async () => ({
      async *stream() {
        yield { type: "text", content: JSON.stringify(result) }
        yield { type: "completed" }
      },
      complete: async () => ({ text: JSON.stringify(result) }),
    }),
  })

  await expect(runtime.runLoopHooks({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "实现一个复杂系统",
  })).resolves.toMatchObject({
    runtimeMessages: [{ sourceID: "runtime:plugin:requirement-orchestration" }],
    orchestrationPlan: {
      parentExecution: { sessionID: "session-1", executionID: "execution-1" },
      strategy: "parallel-by-domain",
    },
  })
})

test("does not inject context for a simple requirement", async () => {
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "text", content: JSON.stringify({ ...result, shouldDecompose: false, delegationStrategy: "single", delegations: [] }) }
        yield { type: "completed" }
      },
      complete: async () => ({ text: JSON.stringify({ ...result, shouldDecompose: false, delegationStrategy: "single", delegations: [] }) }),
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await expect(mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "查看一个文件",
  })).resolves.toBeUndefined()
})

test("does not return an orchestration plan for a simple requirement", async () => {
  const runtime = createNexumPluginRuntime({
    registry: createNexumPluginRegistry({ source: createRequirementOrchestrationPluginSource() }),
    automaticLoopPluginIDs: ["requirement-orchestration"],
    model: async () => ({
      async *stream() {
        yield { type: "text", content: JSON.stringify({ ...result, shouldDecompose: false, delegationStrategy: "single", delegations: [] }) }
        yield { type: "completed" }
      },
      complete: async () => ({ text: JSON.stringify({ ...result, shouldDecompose: false, delegationStrategy: "single", delegations: [] }) }),
    }),
  })

  await expect(runtime.runLoopHooks({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "查看一个文件",
  })).resolves.toEqual({})
})

test("skips orchestration for short low-risk prompts", async () => {
  let calls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "completed" }
      },
      complete: async () => {
        calls += 1
        return { text: JSON.stringify(result) }
      },
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await expect(mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "那你能干啥呢",
  })).resolves.toBeUndefined()
  expect(calls).toBe(0)
})

test("counts Unicode code points for the short-prompt threshold", async () => {
  let calls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "completed" }
      },
      complete: async () => {
        calls += 1
        return { text: JSON.stringify(result) }
      },
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "😀😀😀😀😀😀",
  })

  expect(calls).toBe(0)
})

test("orchestrates prompts at the twelve-character boundary", async () => {
  let calls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "completed" }
      },
      complete: async () => {
        calls += 1
        return { text: JSON.stringify({ ...result, shouldDecompose: false, delegationStrategy: "single", delegations: [] }) }
      },
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "123456789012",
  })

  expect(calls).toBe(1)
})

test("orchestrates short prompts with complexity or risk signals", async () => {
  let calls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "completed" }
      },
      complete: async () => {
        calls += 1
        return { text: JSON.stringify({ ...result, shouldDecompose: false, delegationStrategy: "single", delegations: [] }) }
      },
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "删除数据库",
  })

  expect(calls).toBe(1)
})

test("rejects invalid output so the host can isolate the hook", async () => {
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "text", content: "不是 JSON" }
        yield { type: "completed" }
      },
      complete: async () => ({ text: "不是 JSON" }),
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await expect(mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "请实现一个跨模块的复杂需求",
  })).rejects.toThrow("需求编排模型返回的 JSON 无效")
})

test("repairs one invalid streamed plan before returning control to the host", async () => {
  let completionCalls = 0
  const module = await requirementOrchestrationPlugin.load()
  const entrypoint = (module as { default: { mount: (input: unknown) => Promise<unknown> } }).default
  const mount = await entrypoint.mount({
    sessionID: "session-1",
    pluginID: "requirement-orchestration",
    source: "automatic",
    extensionContext: {},
    services: { model: {
      async *stream() {
        yield { type: "text", content: "不是 JSON" }
        yield { type: "completed" }
      },
      async complete(input: NexumPluginModelInput) {
        completionCalls += 1
        expect(input.messages.at(-1)?.content).toContain("重新生成完整")
        return { text: JSON.stringify(result) }
      },
    } },
  }) as { loopHooks: readonly { handle: (input: unknown) => Promise<unknown> }[] }

  await expect(mount.loopHooks[0]!.handle({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "请实现一个跨模块的复杂需求",
  })).resolves.toMatchObject({ orchestrationPlan: { planID: expect.any(String) } })
  expect(completionCalls).toBe(1)
})

test("fails open through the host runtime when orchestration output is invalid", async () => {
  const runtime = createNexumPluginRuntime({
    registry: createNexumPluginRegistry({ source: createRequirementOrchestrationPluginSource() }),
    automaticLoopPluginIDs: ["requirement-orchestration"],
    model: async () => ({
      async *stream() {
        yield { type: "text", content: "不是 JSON" }
        yield { type: "completed" }
      },
      complete: async () => ({ text: "不是 JSON" }),
    }),
  })

  await expect(runtime.runLoopHooks({
    phase: "prompt.received",
    sessionID: "session-1",
    text: "实现一个复杂跨模块需求",
  })).resolves.toEqual({})
  await expect(runtime.listDiagnostics()).resolves.toMatchObject([
    { code: "plugin_loop_hook_failed", pluginID: "requirement-orchestration", sessionID: "session-1" },
  ])
})

test("loads the orchestration plugin through the in-process registry", async () => {
  const registry = createNexumPluginRegistry({
    source: createRequirementOrchestrationPluginSource(),
  })
  const runtime = createNexumPluginRuntime({
    registry,
    automaticLoopPluginIDs: ["requirement-orchestration"],
    model: async () => ({
      async *stream() {
        yield { type: "text", content: JSON.stringify(result) }
        yield { type: "completed" }
      },
      complete: async (input: NexumPluginModelInput) => ({
        text: JSON.stringify({ ...result, summary: input.messages[1]?.content ?? result.summary }),
      }),
    }),
  })

  await expect(runtime.runLoopHooks({
    phase: "prompt.received",
    sessionID: "session-1",
    executionID: "execution-1",
    text: "实现一个复杂系统",
  })).resolves.toMatchObject({ runtimeMessages: [{ sourceID: "runtime:plugin:requirement-orchestration" }] })
})

test("injects orchestration context into the main Coding Loop without persisting it", async () => {
  const directory = await mkdtemp(`${tmpdir()}/nexum-requirement-orchestration-`)
  const registry = createNexumPluginRegistry({
    source: createRequirementOrchestrationPluginSource(),
  })
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let pluginCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      if (input.sessionID.startsWith("plugin:")) {
        pluginCalls += 1
        yield {
          type: "text",
          content: JSON.stringify(pluginCalls === 1 ? result : {
            ...result,
            shouldDecompose: false,
            delegationStrategy: "single",
            delegations: [],
          }),
        }
      }
      yield { type: "completed" }
    },
  }
  const runtime = createEmbeddedRuntime({
    pluginRegistry: registry,
    automaticLoopPluginIDs: ["requirement-orchestration"],
    model,
  })
  const session = await runtime.sessions.create({ directory })

  await runtime.prompt({ sessionID: session.sessionID, text: "实现一个复杂系统" })

  expect(prompts.some((prompt) => prompt.messages?.some((message) => message.role === "system" && message.sourceID === "runtime:plugin:requirement-orchestration"))).toBe(true)
  expect(await runtime.messageStore.load(session.sessionID)).not.toContainEqual(expect.objectContaining({ sourceID: "runtime:plugin:requirement-orchestration" }))
  await runtime.close()
  await rm(directory, { recursive: true, force: true })
})

test("lets the main Coding Loop continue after bounded orchestration analysis expires", async () => {
  const directory = await mkdtemp(`${tmpdir()}/nexum-requirement-orchestration-timeout-`)
  const registry = createNexumPluginRegistry({
    source: createRequirementOrchestrationPluginSource(),
  })
  const runtime = createEmbeddedRuntime({
    pluginRegistry: registry,
    automaticLoopPluginIDs: ["requirement-orchestration"],
    pluginModelMaxDurationMs: 10,
    model: {
      async *prompt(input) {
        if (input.sessionID.startsWith("plugin:")) {
          while (!input.signal?.aborted) {
            yield { type: "reasoning", reasoningContent: "持续规划" }
            await Bun.sleep(1)
          }
          return
        }
        yield { type: "text", content: "主流程接管" }
        yield { type: "completed" }
      },
    },
  })
  const session = await runtime.sessions.create({ directory })

  await runtime.prompt({ sessionID: session.sessionID, text: "实现一个复杂跨模块系统" })

  expect((await runtime.messageStore.load(session.sessionID)).at(-1)?.content).toContain("主流程接管")
  await runtime.close()
  await rm(directory, { recursive: true, force: true })
})

test("signals the main Coding Loop to keep decomposing after bounded analysis expires", async () => {
  const directory = await mkdtemp(`${tmpdir()}/nexum-requirement-orchestration-timeout-signal-`)
  const registry = createNexumPluginRegistry({
    source: createRequirementOrchestrationPluginSource(),
  })
  const runtime = createEmbeddedRuntime({
    pluginRegistry: registry,
    automaticLoopPluginIDs: ["requirement-orchestration"],
    pluginModelMaxDurationMs: 10,
    model: {
      async *prompt(input) {
        if (input.sessionID.startsWith("plugin:")) {
          while (!input.signal?.aborted) {
            yield { type: "reasoning", reasoningContent: "持续规划" }
            await Bun.sleep(1)
          }
          return
        }
        yield { type: "text", content: "主流程继续拆解" }
        yield { type: "completed" }
      },
    },
  })
  const session = await runtime.sessions.create({ directory })

  const result = await runtime.pluginRuntime.runLoopHooks({
    phase: "prompt.received",
    sessionID: session.sessionID,
    runID: "run-timeout-signal",
    executionID: "execution-timeout-signal",
    text: "请继续完成一个复杂跨模块系统的完整闭环交付",
    messages: [{ role: "user", content: "请继续完成一个复杂跨模块系统的完整闭环交付" }],
  })

  expect(result?.runtimeMessages?.[0]?.content).toContain("需求编排已超时")
  await runtime.close()
  await rm(directory, { recursive: true, force: true })
})

test("submits the plugin plan to the orchestration executor", async () => {
  const directory = await mkdtemp(`${tmpdir()}/nexum-requirement-orchestration-execution-`)
  const registry = createNexumPluginRegistry({
    source: createRequirementOrchestrationPluginSource(),
  })
  let pluginCalls = 0
  const runtime = createEmbeddedRuntime({
    pluginRegistry: registry,
    automaticLoopPluginIDs: ["requirement-orchestration"],
    maxSubagentConcurrentChildren: 2,
    model: {
      async *prompt(input) {
        if (input.sessionID.startsWith("plugin:")) {
          pluginCalls += 1
          yield {
            type: "text",
            content: JSON.stringify(pluginCalls === 1 ? result : {
              ...result,
              shouldDecompose: false,
              delegationStrategy: "single",
              delegations: [],
            }),
          }
          yield { type: "completed" }
          return
        }
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
  })
  const session = await runtime.sessions.create({ directory })

  await runtime.prompt({ sessionID: session.sessionID, text: "实现一个复杂系统" })
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if ((await runtime.orchestrationExecutor.list(session.sessionID))[0]?.state === "completed") break
    await Bun.sleep(5)
  }
  expect((await runtime.orchestrationExecutor.list(session.sessionID))[0]?.state).toBe("completed")
  expect((await runtime.subagentCoordinator.list(session.sessionID)).length).toBe(1)

  await runtime.close()
  await rm(directory, { recursive: true, force: true })
})
