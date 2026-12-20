import { NEXUM_AGENT_CAPABILITIES, NEXUM_AGENT_ROLES } from "@nexum/protocol"
import type { NexumAgentRegistry } from "./agent-registry.ts"
import type {
  AgentCapability,
  AgentDescriptor,
  AgentPerformanceRecord,
  AgentPerformanceSnapshot,
  AgentRouteProposal,
  AgentRequirements,
  AgentRole,
  AgentScore,
  AgentScoreWeights,
  AgentSelectionCandidate,
  AgentSelectionPolicy,
  AgentSelectionResult,
} from "@nexum/protocol"

const DEFAULT_WEIGHTS: Required<AgentScoreWeights> = {
  role: 0.2,
  capability: 0.3,
  successRate: 0.2,
  latency: 0.1,
  retryRate: 0.1,
  cost: 0.05,
  preference: 0.05,
}

export type NexumAgentPerformanceQuery = {
  readonly agentID: string
  readonly role: AgentRole
  readonly taskType?: string
  readonly projectID?: string
}

export interface NexumAgentPerformanceStore {
  readonly record: (record: AgentPerformanceRecord) => void
  readonly snapshot: (query: NexumAgentPerformanceQuery) => AgentPerformanceSnapshot | undefined
}

export interface NexumAgentSelectorOptions {
  readonly registry: NexumAgentRegistry
  readonly performance?: NexumAgentPerformanceStore
}

export interface NexumAgentSelectionInput {
  readonly requirements: AgentRequirements
  readonly taskType?: string
  readonly projectID?: string
  readonly explicitAgentID?: string
  readonly preferredAgentIDs?: readonly string[]
  readonly authenticatedAgentIDs?: readonly string[]
  readonly authorizedAgentIDs?: readonly string[]
  readonly policy?: AgentSelectionPolicy
}

export type NexumAgentSelectionErrorCode = "no_eligible_agent" | "explicit_agent_unavailable" | "invalid_route_proposal"

export class NexumAgentSelectionError extends Error {
  constructor(
    readonly code: NexumAgentSelectionErrorCode,
    message: string,
    readonly agentID?: string,
  ) {
    super(message)
    this.name = "NexumAgentSelectionError"
  }
}

export interface NexumAgentSelector {
  readonly select: (input: NexumAgentSelectionInput) => AgentSelectionResult
  readonly selectProposal: (input: NexumAgentSelectionInput, proposal: AgentRouteProposal) => AgentSelectionResult
}

export function parseNexumAgentRouteProposal(value: unknown): AgentRouteProposal {
  const candidate = parseProposalValue(value)
  if (!isRecord(candidate)) throw new NexumAgentSelectionError("invalid_route_proposal", "Router 输出必须是结构化对象")
  if (candidate.agentID !== undefined && !isValidID(candidate.agentID)) {
    throw new NexumAgentSelectionError("invalid_route_proposal", "Router 输出的 Agent ID 无效")
  }
  if (candidate.role !== undefined && !isAllowed(candidate.role, NEXUM_AGENT_ROLES)) {
    throw new NexumAgentSelectionError("invalid_route_proposal", "Router 输出的角色无效")
  }
  if (candidate.requiredCapabilities !== undefined && (!Array.isArray(candidate.requiredCapabilities) || candidate.requiredCapabilities.some((item) => !isAllowed(item, NEXUM_AGENT_CAPABILITIES)))) {
    throw new NexumAgentSelectionError("invalid_route_proposal", "Router 输出的能力要求无效")
  }
  if (candidate.reason !== undefined && (typeof candidate.reason !== "string" || candidate.reason.length > 512)) {
    throw new NexumAgentSelectionError("invalid_route_proposal", "Router 输出的选择原因无效")
  }
  return {
    ...(typeof candidate.agentID === "string" ? { agentID: candidate.agentID } : {}),
    ...(typeof candidate.role === "string" ? { role: candidate.role as AgentRouteProposal["role"] } : {}),
    ...(Array.isArray(candidate.requiredCapabilities) ? { requiredCapabilities: candidate.requiredCapabilities as AgentCapability[] } : {}),
    ...(typeof candidate.reason === "string" ? { reason: candidate.reason } : {}),
  }
}

export function createNexumAgentPerformanceStore(): NexumAgentPerformanceStore {
  const samples = new Map<string, {
    count: number
    successes: number
    latencyMs: number
    retries: number
    costScore: number
    costSamples: number
  }>()

  return {
    record(record) {
      const key = performanceKey(record)
      const current = samples.get(key) ?? { count: 0, successes: 0, latencyMs: 0, retries: 0, costScore: 0, costSamples: 0 }
      current.count += 1
      if (record.outcome === "success") current.successes += 1
      current.latencyMs += Math.max(0, record.latencyMs)
      current.retries += Math.max(0, record.retries)
      if (record.costScore !== undefined) {
        current.costScore += clamp(record.costScore)
        current.costSamples += 1
      }
      samples.set(key, current)
    },
    snapshot(query) {
      const current = samples.get(performanceKey(query))
      if (!current) return undefined
      return {
        ...query,
        sampleCount: current.count,
        successRate: current.successes / current.count,
        averageLatencyMs: current.latencyMs / current.count,
        retryRate: current.retries / current.count,
        ...(current.costSamples > 0 ? { costScore: current.costScore / current.costSamples } : {}),
      }
    },
  }
}

export function createNexumAgentSelector(options: NexumAgentSelectorOptions): NexumAgentSelector {
  return {
    select(input) {
      const descriptors = options.registry.list()
      const policy = input.policy ?? {}
      const candidates = descriptors.map((descriptor) => evaluateCandidate(descriptor, input, policy, options.performance))
      const eligible = candidates.filter((candidate): candidate is AgentSelectionCandidate & { readonly score: AgentScore } => candidate.eligible && candidate.score !== undefined)
      const explicit = input.explicitAgentID ? candidates.find((candidate) => candidate.agentID === input.explicitAgentID) : undefined
      if (input.explicitAgentID && explicit?.eligible && explicit.score) {
        const descriptor = descriptors.find((item) => item.id === explicit.agentID)!
        return {
          selected: descriptor,
          score: explicit.score,
          candidates,
          reason: "使用用户显式选择的 Agent",
          fallbackUsed: false,
        }
      }
      if (input.explicitAgentID && policy.fallback === "none") {
        throw new NexumAgentSelectionError("explicit_agent_unavailable", "显式 Agent 不可用，且当前策略禁止 fallback", input.explicitAgentID)
      }
      if (eligible.length === 0) throw new NexumAgentSelectionError("no_eligible_agent", "没有满足任务硬约束的可用 Agent")
      const selected = [...eligible].sort((left, right) => right.score.total - left.score.total || left.agentID.localeCompare(right.agentID))[0]
      if (!selected) throw new NexumAgentSelectionError("no_eligible_agent", "没有满足任务硬约束的可用 Agent")
      const descriptor = descriptors.find((item) => item.id === selected.agentID)!
      return {
        selected: descriptor,
        score: selected.score,
        candidates,
        reason: input.explicitAgentID ? "显式 Agent 不可用，已按 fallback policy 选择最高分候选" : "按硬约束过滤后选择最高分候选",
        fallbackUsed: input.explicitAgentID !== undefined,
      }
    },
    selectProposal(input, proposal) {
      const requirements = {
        ...input.requirements,
        ...(proposal.role ? { preferredRoles: [proposal.role] } : {}),
        ...(proposal.requiredCapabilities
          ? { requiredCapabilities: [...new Set([...input.requirements.requiredCapabilities, ...proposal.requiredCapabilities])] }
          : {}),
      }
      return this.select({
        ...input,
        requirements,
        ...(input.explicitAgentID ? {} : proposal.agentID ? { explicitAgentID: proposal.agentID } : {}),
      })
    },
  }
}

function evaluateCandidate(
  descriptor: AgentDescriptor,
  input: NexumAgentSelectionInput,
  policy: AgentSelectionPolicy,
  performance: NexumAgentPerformanceStore | undefined,
): AgentSelectionCandidate {
  const rejectionReason = rejectReason(descriptor, input, policy)
  if (rejectionReason) return { agentID: descriptor.id, eligible: false, rejectionReason }
  const performanceSnapshot = performance?.snapshot({
    agentID: descriptor.id,
    role: input.requirements.requiredRoles?.[0] ?? descriptor.roles[0] ?? "general",
    ...(input.taskType ? { taskType: input.taskType } : {}),
    ...(input.projectID ? { projectID: input.projectID } : {}),
  })
  const score = scoreCandidate(descriptor, input, performanceSnapshot, policy.weights)
  return { agentID: descriptor.id, eligible: true, score }
}

function rejectReason(descriptor: AgentDescriptor, input: NexumAgentSelectionInput, policy: AgentSelectionPolicy): string | undefined {
  if (descriptor.status === "disabled") return "Agent 已禁用"
  if (descriptor.status === "unavailable") return "Agent 当前不可用"
  if (descriptor.status === "degraded" && !policy.allowDegraded) return "Agent 处于 degraded 状态"
  if (input.requirements.requiredRoles?.some((role) => !descriptor.roles.includes(role))) return "缺少任务要求的角色"
  if (input.requirements.requiredCapabilities.some((capability) => !descriptor.capabilities.includes(capability))) return "缺少任务要求的能力"
  if (input.authorizedAgentIDs && !input.authorizedAgentIDs.includes(descriptor.id)) return "当前调用方未被授权使用 Agent"
  if (input.authenticatedAgentIDs && descriptor.authRef && !input.authenticatedAgentIDs.includes(descriptor.id)) return "Agent 凭证未通过认证"
  return undefined
}

function scoreCandidate(
  descriptor: AgentDescriptor,
  input: NexumAgentSelectionInput,
  performance: AgentPerformanceSnapshot | undefined,
  configuredWeights: AgentScoreWeights | undefined,
): AgentScore {
  const weights = { ...DEFAULT_WEIGHTS, ...configuredWeights }
  const preferredRoles = input.requirements.preferredRoles ?? []
  const preferredCapabilities = input.requirements.preferredCapabilities ?? []
  const factors = {
    role: preferredRoles.length === 0 ? 0.5 : preferredRoles.filter((role) => descriptor.roles.includes(role)).length / preferredRoles.length,
    capability: preferredCapabilities.length === 0 ? 0.5 : preferredCapabilities.filter((capability) => descriptor.capabilities.includes(capability)).length / preferredCapabilities.length,
    successRate: performance?.successRate ?? 0.5,
    latency: performance ? 1 - clamp(performance.averageLatencyMs / 10_000) : 0.5,
    retryRate: performance ? 1 - clamp(performance.retryRate) : 0.5,
    cost: performance?.costScore ?? 0.5,
    preference: input.preferredAgentIDs?.includes(descriptor.id) ? 1 : 0,
  }
  const total = roundScore(
    factors.role * weights.role +
      factors.capability * weights.capability +
      factors.successRate * weights.successRate +
      factors.latency * weights.latency +
      factors.retryRate * weights.retryRate +
      factors.cost * weights.cost +
      factors.preference * weights.preference,
  )
  return {
    agentID: descriptor.id,
    total,
    factors,
    reasons: [
      `角色匹配 ${toPercent(factors.role)}`,
      `能力匹配 ${toPercent(factors.capability)}`,
      `历史成功率 ${toPercent(factors.successRate)}`,
      `平均延迟 ${performance ? `${Math.round(performance.averageLatencyMs)}ms` : "无历史数据"}`,
      `重试率 ${toPercent(1 - factors.retryRate)}`,
      ...(factors.preference > 0 ? ["命中用户偏好"] : []),
    ],
  }
}

function performanceKey(value: NexumAgentPerformanceQuery): string {
  return [value.agentID, value.role, value.taskType ?? "*", value.projectID ?? "*"].join("|")
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function roundScore(value: number): number {
  return Math.round(value * 10_000) / 10_000
}

function toPercent(value: number): string {
  return `${Math.round(clamp(value) * 100)}%`
}

function parseProposalValue(value: unknown): unknown {
  if (typeof value !== "string") return value
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function isValidID(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,64}$/.test(value)
}

function isAllowed<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.includes(value as T)
}
