/** Session Skill binding 的生命周期、权限和 Registry reconcile 编排。 */

import type {
  PermissionPort,
  ToolRequest,
  NexumSkillInvocationInput,
  NexumSkillInvocationPort,
  NexumSessionSkillBinding,
  NexumSessionSkillBindingStore,
  NexumSkillRegistry,
  NexumSkillSummary,
  NexumSessionSkillSourceInput,
} from "@nexum/core"
import { NexumSkillInvocationError } from "@nexum/core"

export interface NexumSessionSkillRuntimeOptions {
  readonly registry: NexumSkillRegistry
  readonly store: NexumSessionSkillBindingStore
  readonly permission: PermissionPort
}

export interface NexumSessionSkillState extends NexumSessionSkillBinding {
  readonly summary?: NexumSkillSummary
}

export interface NexumSessionSkillRuntime {
  readonly list: (sessionID: string) => Promise<readonly NexumSessionSkillState[]>
  readonly enable: (sessionID: string, skillID: string) => Promise<NexumSessionSkillBinding>
  readonly disable: (sessionID: string, skillID: string) => Promise<void>
  readonly reconcile: (sessionID: string) => Promise<readonly NexumSessionSkillBinding[]>
  readonly refresh: (sessionID: string, skillID?: string) => Promise<readonly NexumSkillSummary[]>
  readonly add: (sessionID: string, input: NexumSessionSkillSourceInput) => Promise<NexumSessionSkillBinding>
  readonly addMany?: (sessionID: string, inputs: readonly NexumSessionSkillSourceInput[]) => Promise<readonly NexumSessionSkillBinding[]>
  readonly update: (sessionID: string, skillID: string, input: NexumSessionSkillSourceInput) => Promise<NexumSessionSkillBinding>
  readonly remove: (sessionID: string, skillID: string) => Promise<void>
  readonly fork: (sourceSessionID: string, targetSessionID: string) => Promise<void>
}

export function createNexumSessionSkillInvocationPort(options: {
  readonly invocation: NexumSkillInvocationPort
  readonly sessionSkills: NexumSessionSkillRuntime
}): NexumSkillInvocationPort {
  return {
    resolve: async (input: NexumSkillInvocationInput) => options.invocation.resolve({
      ...input,
      sessionSkills: await options.sessionSkills.reconcile(input.sessionID),
    }),
  }
}

const SKILL_PERMISSION_ACTION = "skill.use"

export function createNexumSessionSkillRuntime(options: NexumSessionSkillRuntimeOptions): NexumSessionSkillRuntime {
  return { list, enable, disable, reconcile, refresh, add, addMany, update, remove, fork }

  async function add(sessionID: string, input: NexumSessionSkillSourceInput): Promise<NexumSessionSkillBinding> {
    const owner = { namespace: "session" as const, sessionID }
    const summary = await options.registry.registerFor?.(owner, input)
    if (!summary) throw new NexumSkillInvocationError("skill_not_found", "Session Skill 来源无效", input.name)
    try {
      return await enable(sessionID, summary.id)
    } catch (error) {
      await options.registry.removeFor?.(owner, summary.id)
      throw error
    }
  }

  /**
   * 按顺序添加一批 Session Skill，失败时回滚本批次新建的 Skill。
   *
   * @param sessionID - 目标 Session 标识
   * @param inputs - 批量 Skill 来源
   * @returns 按输入顺序返回的 binding
   * @author lvdaxianer@yeah.net
   * @date 2026-12-13
   */
  async function addMany(sessionID: string, inputs: readonly NexumSessionSkillSourceInput[]): Promise<readonly NexumSessionSkillBinding[]> {
    if (inputs.length === 0 || inputs.length > 64) throw new NexumSkillInvocationError("skill_not_found", "Session Skill 批次必须包含 1 到 64 项", "batch")
    if (new Set(inputs.map((input) => input.name)).size !== inputs.length) throw new NexumSkillInvocationError("skill_not_found", "Session Skill 批次不能包含重复 name", "batch")
    const owner = { namespace: "session" as const, sessionID }
    const existing = new Set((await options.registry.listFor?.(owner) ?? []).map((summary) => summary.id))
    const previousBindings = await options.store.list(sessionID)
    const created: string[] = []
    const bindings: NexumSessionSkillBinding[] = []
    try {
      for (const input of inputs) {
        const binding = await add(sessionID, input)
        bindings.push(binding)
        if (!existing.has(binding.skillID)) created.push(binding.skillID)
      }
      return bindings
    } catch (error) {
      await options.store.replace(sessionID, previousBindings).catch(() => {})
      await Promise.allSettled(created.map((skillID) => options.registry.removeFor?.(owner, skillID)))
      throw error
    }
  }

  async function remove(sessionID: string, skillID: string): Promise<void> {
    const current = (await list(sessionID)).find((item) => item.skillID === skillID)
    await disable(sessionID, skillID)
    if (current?.summary?.namespace === "session") await options.registry.removeFor?.({ namespace: "session", sessionID }, skillID)
  }

  async function update(sessionID: string, skillID: string, input: NexumSessionSkillSourceInput): Promise<NexumSessionSkillBinding> {
    if (input.name !== skillID || !input.path) throw new NexumSkillInvocationError("skill_not_found", "Session Skill 更新需要保持 name 不变并提供 path", skillID)
    const current = (await options.registry.listFor?.({ namespace: "session", sessionID }) ?? []).find((summary) => summary.id === skillID)
    assertSkillCanEnable(current, skillID)
    await evaluateSkillPermission(sessionID, skillID)
    const summary = await options.registry.updateFor?.({ namespace: "session", sessionID }, skillID, { name: skillID, path: input.path })
    if (!summary) throw new NexumSkillInvocationError("skill_not_found", `Session Skill 不存在: ${skillID}`, skillID)
    assertSkillCanEnable(summary, skillID)
    return bind(sessionID, summary, true)
  }

  async function refresh(sessionID: string, skillID?: string): Promise<readonly NexumSkillSummary[]> {
    await options.registry.refreshFor?.({ namespace: "session", sessionID }, skillID)
    await reconcile(sessionID)
    return options.registry.listFor?.({ namespace: "session", sessionID }) ?? []
  }

  async function fork(sourceSessionID: string, targetSessionID: string): Promise<void> {
    await options.registry.copySession?.(sourceSessionID, targetSessionID)
    const targetSummaries = await visibleSummaries(targetSessionID)
    try {
      const sourceBindings = await options.store.list(sourceSessionID)
      await options.store.delete(targetSessionID)
      await sourceBindings.filter((binding) => binding.status === "enabled").reduce(async (pending, binding) => {
        await pending
        const summary = targetSummaries.find((item) => item.id === binding.skillID)
        assertSkillCanEnable(summary, binding.skillID)
        await bind(targetSessionID, summary)
      }, Promise.resolve())
    } catch (error) {
      await options.store.delete(targetSessionID).catch(() => {})
      await Promise.all(targetSummaries
        .filter((summary) => summary.namespace === "session" && summary.sessionID === targetSessionID)
        .map((summary) => options.registry.removeFor?.({ namespace: "session", sessionID: targetSessionID }, summary.id)))
      throw error
    }
  }

  async function list(sessionID: string): Promise<readonly NexumSessionSkillState[]> {
    const bindings = await reconcile(sessionID)
    const summaries = await visibleSummaries(sessionID)
    return bindings.map((binding) => {
      const summary = summaries.find((item) => item.id === binding.skillID)
      return summary ? { ...binding, summary } : binding
    })
  }

  async function enable(sessionID: string, skillID: string): Promise<NexumSessionSkillBinding> {
    const summary = await findSummary(sessionID, skillID)
    assertSkillCanEnable(summary, skillID)
    return bind(sessionID, summary)
  }

  async function bind(sessionID: string, summary: NexumSkillSummary, permissionAlreadyGranted = false): Promise<NexumSessionSkillBinding> {
    if (!permissionAlreadyGranted) await evaluateSkillPermission(sessionID, summary.id)
    const binding = createBinding(sessionID, summary)
    const current = await options.store.list(sessionID)
    await options.store.replace(sessionID, [...current.filter((item) => item.skillID !== summary.id), binding])
    return binding
  }

  async function evaluateSkillPermission(sessionID: string, skillID: string): Promise<void> {
    const effect = await options.permission.evaluate(createPermissionRequest(sessionID, skillID))
    if (effect !== "allow") throw new NexumSkillInvocationError("skill_permission_denied", `Skill 权限被拒绝: ${skillID}`, skillID)
  }

  async function disable(sessionID: string, skillID: string): Promise<void> {
    const current = await options.store.list(sessionID)
    await options.store.replace(sessionID, current.filter((binding) => binding.skillID !== skillID))
  }

  async function reconcile(sessionID: string): Promise<readonly NexumSessionSkillBinding[]> {
    const current = await options.store.list(sessionID)
    if (current.length === 0) return current
    await options.registry.refreshFor?.({ namespace: "session", sessionID })
    const summaries = await visibleSummaries(sessionID)
    const next = current.map((binding) => reconcileBinding(binding, summaries))
    if (next.some((binding, index) => !sameBinding(binding, current[index]!))) await options.store.replace(sessionID, next)
    return next
  }

  async function findSummary(sessionID: string, skillID: string): Promise<NexumSkillSummary | undefined> {
    return (await visibleSummaries(sessionID)).find((summary) => summary.id === skillID)
  }

  async function visibleSummaries(sessionID: string): Promise<readonly NexumSkillSummary[]> {
    const global = await options.registry.list()
    const session = sessionID ? await options.registry.listFor?.({ namespace: "session", sessionID }) ?? [] : []
    const summaries = new Map(global.map((summary) => [summary.id, summary]))
    session.forEach((summary) => summaries.set(summary.id, summary))
    return [...summaries.values()]
  }
}

function createBinding(sessionID: string, summary: NexumSkillSummary): NexumSessionSkillBinding {
  return {
    sessionID,
    skillID: summary.id,
    skillDigest: summary.digest,
    status: "enabled",
    updatedAt: new Date().toISOString(),
  }
}

function reconcileBinding(binding: NexumSessionSkillBinding, summaries: readonly NexumSkillSummary[]): NexumSessionSkillBinding {
  const summary = summaries.find((item) => item.id === binding.skillID)
  if (!summary || summary.status !== "ready") return binding.status === "unavailable" ? binding : { ...binding, status: "unavailable", updatedAt: new Date().toISOString() }
  if (binding.status === "enabled" && binding.skillDigest === summary.digest) return binding
  return { ...binding, skillDigest: summary.digest, status: "enabled", updatedAt: new Date().toISOString() }
}

function sameBinding(left: NexumSessionSkillBinding, right: NexumSessionSkillBinding): boolean {
  return left.sessionID === right.sessionID &&
    left.skillID === right.skillID &&
    left.skillDigest === right.skillDigest &&
    left.status === right.status &&
    left.updatedAt === right.updatedAt
}

function assertSkillCanEnable(summary: NexumSkillSummary | undefined, skillID: string): asserts summary is NexumSkillSummary {
  if (!summary) throw new NexumSkillInvocationError("skill_not_found", `Skill 不存在: ${skillID}`, skillID)
  if (summary.status !== "ready") throw new NexumSkillInvocationError("skill_not_ready", `Skill 不可启用: ${skillID}`, skillID)
}

function createPermissionRequest(sessionID: string, skillID: string): ToolRequest {
  return {
    sessionID,
    toolName: "skill",
    action: SKILL_PERMISSION_ACTION,
    resource: skillID,
    input: { skillID },
  }
}
