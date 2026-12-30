/**
 * Nexum Core 的内存权限审批 Broker。
 *
 * Goal 模式先按 Session 状态直接放行；普通模式再按持久化权限策略判定：命中 `allow`
 * 直接放行，命中 `deny` 直接拒绝，未命中策略时才创建 pending 请求阻塞等待 UI 决策。
 * 完全访问规则可放行危险和工作区外请求，但明确 deny 仍由策略优先处理。
 * 单次批准仍然可用；「始终允许」
 * 会同时写入进程内的精确授权和 action-agnostic（只按资源匹配所有工具）的全局 allow
 * 策略，重启后策略依然生效。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */

import type { NexumResourceSpace, PermissionEffect, PermissionPort, PermissionRequestSnapshot, ToolRequest } from "./index.js"
import type { NexumInteractionStore } from "./interaction-store.js"
import {
  evaluateNexumPermissionPolicy,
  isNexumFullAccessRule,
  nexumAnyToolAction,
  type NexumPermissionPolicyStore,
} from "./permission-policy.js"
import { redactNexumSensitiveText, redactNexumSensitiveValue } from "./redaction.js"

export { redactNexumSensitiveText, redactNexumSensitiveValue }

/** Nexum 权限审批决策。 */
export type NexumPermissionDecision = "allow_once" | "allow_always" | "deny"

/** 对外展示的待审批权限请求。 */
export interface NexumPermissionRequest {
  readonly id: string
  readonly sessionID: string
  readonly action: string
  readonly resource: string
  readonly space?: NexumResourceSpace
  readonly requiresExplicitConsent?: boolean
  readonly reason?: string
}

/** 权限审批请求参数。 */
export interface NexumPermissionReply {
  readonly sessionID: string
  readonly requestID: string
  readonly decision: NexumPermissionDecision
}

/** 权限 Broker 领域错误码。 */
export type NexumPermissionErrorCode = "invalid_decision" | "not_found" | "session_mismatch"

/** 权限 Broker 领域错误。 */
export class NexumPermissionError extends Error {
  constructor(
    readonly code: NexumPermissionErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumPermissionError"
  }
}

/** 可阻塞等待审批并查询/回复 pending request 的权限端口。 */
export interface NexumPermissionBroker extends PermissionPort {
  /** 该 Broker 使用的权限策略存储，供管理接口读写。 */
  readonly policy: NexumPermissionPolicyStore
  readonly list: (sessionID: string) => Promise<readonly NexumPermissionRequest[]>
  readonly reply: (input: NexumPermissionReply) => Promise<NexumPermissionDecision>
  readonly cancel: (sessionID: string, requestID?: string) => Promise<void>
  /** 将指定 Session 中已有的 pending 请求按一次性允许结算。 */
  readonly activateGoalMode?: (sessionID: string) => Promise<void>
}

export interface NexumPermissionBrokerOptions {
  readonly interactionStore?: NexumInteractionStore
  /** 必须显式注入策略 Store，避免权限策略默默退化为进程内状态。 */
  readonly policyStore: NexumPermissionPolicyStore
  /** 查询 Session 是否开启目标模式。 */
  readonly isGoalMode?: (sessionID: string) => Promise<boolean>
}

interface PendingPermission {
  readonly request: NexumPermissionRequest
  readonly resolve: (decision: NexumPermissionDecision) => void
  settled?: NexumPermissionDecision
}

/**
 * 创建先查策略、再逐次询问的权限 Broker。
 *
 * @param options - 交互持久化与权限策略 Store
 * @returns 会先判定策略、未命中时阻塞等待显式 reply 的 PermissionPort
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function createNexumPermissionBroker(options: NexumPermissionBrokerOptions): NexumPermissionBroker {
  const pending = new Map<string, PendingPermission>()
  const resolved = new Map<string, { sessionID: string; decision: NexumPermissionDecision }>()
  const allowAlways = new Set<string>()
  const observers = new Set<(request: PermissionRequestSnapshot) => Promise<void> | void>()
  const policy = options.policyStore

  return {
    policy,
    async evaluate(request: ToolRequest): Promise<PermissionEffect> {
      if (await options.isGoalMode?.(request.sessionID)) return "allow"
      const decision = evaluateNexumPermissionPolicy(request, await policy.list())
      if (decision.effect === "deny") return "deny"
      // 外部资源只接受精确授权或全局完全访问标记。
      if (decision.effect === "allow" && (!request.requiresExplicitConsent || await isAllowRuleForRequest(policy, decision.ruleID, request.resource))) return "allow"
      // 进程内的「始终允许」授权只覆盖完全相同的 action 和 resource，且不能越过策略拒绝。
      if (allowAlways.has(`${request.action}:${request.resource}`)) return "allow"

      const permission = createPendingPermission(request)
      const decisionPromise = new Promise<NexumPermissionDecision>((resolve) => {
        pending.set(permission.request.id, { ...permission, resolve })
      })
      // 先同步通知观察者，再落盘和阻塞，保证 permission.requested 带真实 requestID 先发出。
      for (const observer of observers) await observer(permission.request)
      try {
        await options.interactionStore?.save({
          requestID: permission.request.id,
          sessionID: permission.request.sessionID,
          status: "pending",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          kind: "permission",
          action: permission.request.action,
          resource: permission.request.resource,
          reason: permission.request.reason,
        })
      } catch (error) {
        pending.delete(permission.request.id)
        throw error
      }
      const reply = await decisionPromise
      pending.delete(permission.request.id)
      await options.interactionStore?.delete(permission.request.id)
      resolved.set(permission.request.id, { sessionID: request.sessionID, decision: reply })
      if (reply === "allow_always") {
        allowAlways.add(`${request.action}:${request.resource}`)
        await rememberAlwaysAllowed(policy, request)
      }
      return reply === "deny" ? "deny" : "allow"
    },
    async activateGoalMode(sessionID) {
      const requests = Array.from(pending.values()).filter((item) => item.request.sessionID === sessionID)
      await Promise.all(requests.map(async (active) => {
        if (active.settled) return
        active.settled = "allow_once"
        pending.delete(active.request.id)
        await options.interactionStore?.delete(active.request.id)
        resolved.set(active.request.id, { sessionID, decision: "allow_once" })
        active.resolve("allow_once")
      }))
    },
    async list(sessionID) {
      return Array.from(pending.values())
        .filter((item) => item.request.sessionID === sessionID)
        .map((item) => ({ ...item.request }))
    },
    async reply(input) {
      assertDecision(input.decision)
      const active = pending.get(input.requestID)
      if (active) {
        if (active.request.sessionID !== input.sessionID) {
          throw new NexumPermissionError("session_mismatch", "权限请求不属于当前 Session")
        }
        if (active.settled) return active.settled
        active.settled = input.decision
        active.resolve(input.decision)
        return input.decision
      }
      const previous = resolved.get(input.requestID)
      if (previous?.sessionID === input.sessionID) return previous.decision
      throw new NexumPermissionError("not_found", "权限请求不存在")
    },
    observe(listener) {
      observers.add(listener)
      return () => void observers.delete(listener)
    },
    async cancel(sessionID, requestID) {
      let cancelled = false
      for (const [id, active] of pending) {
        if (active.request.sessionID !== sessionID || (requestID !== undefined && requestID !== id)) continue
        active.settled = "deny"
        active.resolve("deny")
        void options.interactionStore?.delete(id)
        cancelled = true
        if (requestID !== undefined) break
      }
      if (requestID !== undefined && !cancelled && resolved.get(requestID)?.sessionID !== sessionID) {
        throw new NexumPermissionError("not_found", "权限请求不存在")
      }
    },
  }
}

/**
 * 把「始终允许」固化为 action-agnostic 的全局策略，供后续同资源请求和重启后的服务复用。
 *
 * 规则使用 `action = "*"`，只按 resource 匹配所有工具；危险操作仍要求 resource 精确匹配，
 * 因此这里写入的是用户刚刚批准的精确资源。策略写入失败不影响本次已经批准的调用；
 * 重复策略由 Store 拒绝，这里同样忽略。
 *
 * @param policy - 权限策略存储
 * @param request - 已获批准的工具请求
 * @returns 写入完成的 Promise
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
async function rememberAlwaysAllowed(policy: NexumPermissionPolicyStore, request: ToolRequest): Promise<void> {
  await policy
    .add({ action: nexumAnyToolAction, resource: request.resource, effect: "allow", scope: "global" })
    .catch(() => undefined)
}

function createPendingPermission(request: ToolRequest): PendingPermission {
  return {
    request: {
      id: crypto.randomUUID(),
      sessionID: request.sessionID,
      action: request.requiresExplicitConsent ? "external_directory" : request.action,
      resource: redactNexumSensitiveText(request.resource),
      ...(request.space ? { space: request.space } : {}),
      ...(request.requiresExplicitConsent ? { requiresExplicitConsent: true } : {}),
      reason: request.requiresExplicitConsent ? `工具 ${request.toolName} 申请访问工作空间外资源，需要用户明确授权` : `工具 ${request.toolName} 需要权限审批`,
    },
    resolve: () => undefined,
  }
}

/**
 * 判断允许规则是否能满足当前工具请求。
 *
 * @param policy - 权限策略存储
 * @param ruleID - 已命中的策略标识
 * @param resource - 当前工具资源
 * @returns 规则是否允许该资源请求
 */
async function isAllowRuleForRequest(policy: NexumPermissionPolicyStore, ruleID: string | undefined, resource: string): Promise<boolean> {
  // 找不到命中规则时不能绕过外部资源审批。
  if (!ruleID) return false
  const rule = await policy.get(ruleID)
  // 非 allow 结果不能作为外部资源放行依据。
  if (rule?.effect !== "allow") return false
  // 全局完全访问标记可以覆盖危险和工作区外资源。
  if (isNexumFullAccessRule(rule)) return true
  return !rule.resource.includes("*") && !rule.resource.includes("?") && rule.resource === resource
}

/** 校验外部传入的权限决策。 */
function assertDecision(decision: string): asserts decision is NexumPermissionDecision {
  if (decision !== "allow_once" && decision !== "allow_always" && decision !== "deny") {
    throw new NexumPermissionError("invalid_decision", "无效的权限决策")
  }
}
