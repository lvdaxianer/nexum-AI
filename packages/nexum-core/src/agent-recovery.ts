/**
 * Nexum Core 的 Provider Session binding 与恢复决策端口。
 *
 * Core 只决定恢复策略和安全 checkpoint 摘要，不能把厂商 session 类型、原始
 * prompt 或凭证写入恢复计划；真正的 resume/continue 由 Adapter 执行。
 */

import type { AgentBinding, AgentRecoveryAction, AgentRecoveryPlan } from "@nexum/protocol"

export type NexumAgentRecoveryErrorCode = "attempt_limit" | "invalid_binding" | "binding_not_found"

export class NexumAgentRecoveryError extends Error {
  constructor(
    readonly code: NexumAgentRecoveryErrorCode,
    message: string,
    readonly dispatchID?: string,
  ) {
    super(message)
    this.name = "NexumAgentRecoveryError"
  }
}

export interface NexumAgentBindingStore {
  readonly save: (binding: AgentBinding) => Promise<AgentBinding>
  readonly get: (dispatchID: string) => Promise<AgentBinding | undefined>
  readonly list: (taskID?: string) => Promise<readonly AgentBinding[]>
}

export interface NexumAgentBindingStoreOptions {
  readonly initial?: readonly AgentBinding[]
  readonly maxEntries?: number
}

export type NexumAgentRecoveryPlanInput = {
  readonly dispatchID: string
  readonly providerID: string
  readonly attempt?: number
  readonly requestedAction?: AgentRecoveryAction
  readonly resumeAvailable?: boolean
  readonly providerSwitch?: boolean
}

export interface NexumAgentRecoveryCoordinatorOptions {
  readonly store?: NexumAgentBindingStore
  readonly maxAttempts?: number
}

export interface NexumAgentRecoveryCoordinator {
  readonly store: NexumAgentBindingStore
  readonly plan: (input: NexumAgentRecoveryPlanInput) => Promise<AgentRecoveryPlan>
}

export function createNexumAgentBindingStore(options: NexumAgentBindingStoreOptions = {}): NexumAgentBindingStore {
  const maxEntries = normalizePositive(options.maxEntries, 1_000)
  const bindings = new Map<string, AgentBinding>()
  options.initial?.forEach((binding) => {
    validateBinding(binding)
    bindings.set(binding.dispatchID, cloneBinding(binding)!)
  })
  return {
    save: async (binding) => {
      validateBinding(binding)
      if (!bindings.has(binding.dispatchID) && bindings.size >= maxEntries) {
        const oldest = bindings.keys().next().value
        if (typeof oldest === "string") bindings.delete(oldest)
      }
      bindings.set(binding.dispatchID, cloneBinding(binding)!)
      return cloneBinding(binding)!
    },
    get: async (dispatchID) => cloneBinding(bindings.get(dispatchID)),
    list: async (taskID) => [...bindings.values()]
      .filter((binding) => taskID === undefined || binding.taskID === taskID)
      .map((binding) => cloneBinding(binding)!),
  }
}

export function createNexumAgentRecoveryCoordinator(options: NexumAgentRecoveryCoordinatorOptions = {}): NexumAgentRecoveryCoordinator {
  const store = options.store ?? createNexumAgentBindingStore()
  const maxAttempts = normalizePositive(options.maxAttempts, 3)
  const attempts = new Map<string, number>()
  return {
    store,
    plan: async (input) => {
      validatePlanInput(input)
      const attempt = input.attempt ?? ((attempts.get(input.dispatchID) ?? 0) + 1)
      attempts.set(input.dispatchID, attempt)
      if (attempt > maxAttempts) throw new NexumAgentRecoveryError("attempt_limit", "Provider Session 恢复次数已耗尽", input.dispatchID)
      const binding = await store.get(input.dispatchID)
      const checkpointSummary = binding ? createCheckpointSummary(binding) : undefined
      const action = chooseAction(input, binding, checkpointSummary)
      return {
        action,
        attempt,
        dispatchID: input.dispatchID,
        providerID: input.providerID,
        ...(action === "resume" || action === "continue" ? { providerSessionID: binding?.providerSessionID } : {}),
        ...(action === "continue" || action === "provider_switch" ? { checkpointSummary } : {}),
        completed: false,
      }
    },
  }
}

function chooseAction(
  input: NexumAgentRecoveryPlanInput,
  binding: AgentBinding | undefined,
  checkpointSummary: string | undefined,
): AgentRecoveryAction {
  if (input.requestedAction === "clean_retry" || input.requestedAction === "race") return input.requestedAction
  const switched = input.providerSwitch || (binding !== undefined && binding.agentID !== input.providerID)
  if (switched) return "provider_switch"
  if (!binding) return "clean_retry"
  if (input.requestedAction === "resume" && input.resumeAvailable && binding.providerSessionID) return "resume"
  if (input.resumeAvailable && binding.providerSessionID) return "resume"
  if (checkpointSummary) return "continue"
  return "clean_retry"
}

function createCheckpointSummary(binding: AgentBinding): string {
  const inputID = binding.lastAcceptedInputID ?? "未知"
  const turnID = binding.lastSettledTurnID ?? "未知"
  return `Provider Session ${binding.providerSessionID} 的最后已接受输入 ${inputID}，最后结算 ${turnID}；请从 checkpoint 继续。`
}

function validatePlanInput(input: NexumAgentRecoveryPlanInput): void {
  if (!isSafeID(input.dispatchID) || !isSafeID(input.providerID)) {
    throw new NexumAgentRecoveryError("invalid_binding", "恢复计划标识无效", input.dispatchID)
  }
  if (input.attempt !== undefined && (!Number.isSafeInteger(input.attempt) || input.attempt < 1)) {
    throw new NexumAgentRecoveryError("invalid_binding", "恢复 attempt 无效", input.dispatchID)
  }
}

function validateBinding(binding: AgentBinding): void {
  if (!isSafeID(binding.dispatchID) || !isSafeID(binding.taskID) || !isSafeID(binding.agentID) || !isSafeID(binding.providerSessionID)) {
    throw new NexumAgentRecoveryError("invalid_binding", "AgentBinding 标识无效", binding.dispatchID)
  }
  if (binding.executionID !== undefined && !isSafeID(binding.executionID)) {
    throw new NexumAgentRecoveryError("invalid_binding", "execution claim 标识无效", binding.dispatchID)
  }
}

function cloneBinding(binding: AgentBinding | undefined): AgentBinding | undefined {
  return binding ? {
    ...binding,
    ...(binding.checkpoint ? { checkpoint: { ...binding.checkpoint } } : {}),
  } : undefined
}

function normalizePositive(value: number | undefined, fallback: number): number {
  return Number.isSafeInteger(value) && value !== undefined && value > 0 ? value : fallback
}

function isSafeID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}
