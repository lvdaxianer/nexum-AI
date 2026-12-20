/** Nexum Core 的外部事件 intake、过滤和 reactive wakeup 边界。 */

import type { AgentTriggerInput, AgentTriggerRule } from "@nexum/protocol"
import { createNexumAgentInboxStore } from "./agent-inbox.js"
import type { NexumAgentInboxStore } from "./agent-inbox.js"

export type NexumAgentTriggerErrorCode = "invalid_rule" | "invalid_event" | "unknown_task" | "duplicate_rule"

export class NexumAgentTriggerError extends Error {
  constructor(
    readonly code: NexumAgentTriggerErrorCode,
    message: string,
    readonly id?: string,
  ) {
    super(message)
    this.name = "NexumAgentTriggerError"
  }
}

export type NexumAgentTriggerResult = {
  readonly duplicate: boolean
  readonly deliveryID: string
  readonly matchedRules: readonly string[]
  readonly wakeups: readonly string[]
}

export interface NexumAgentTriggerIntakeOptions {
  readonly inbox?: NexumAgentInboxStore
  readonly taskExists?: (taskID: string) => boolean
}

export interface NexumAgentTriggerIntake {
  readonly inbox: NexumAgentInboxStore
  readonly registerRule: (rule: AgentTriggerRule) => void
  readonly setReactiveWakeup: (agentID: string, enabled: boolean) => void
  readonly ingest: (input: AgentTriggerInput) => Promise<NexumAgentTriggerResult>
}

export function createNexumAgentTriggerIntake(options: NexumAgentTriggerIntakeOptions = {}): NexumAgentTriggerIntake {
  const inbox = options.inbox ?? createNexumAgentInboxStore()
  const rules = new Map<string, AgentTriggerRule>()
  const deliveries = new Map<string, NexumAgentTriggerResult>()
  const reactiveWakeups = new Map<string, boolean>()
  return {
    inbox,
    registerRule: (rule) => {
      validateRule(rule)
      if (rules.has(rule.id)) throw new NexumAgentTriggerError("duplicate_rule", "触发规则已存在", rule.id)
      rules.set(rule.id, { ...rule })
    },
    setReactiveWakeup: (agentID, enabled) => {
      if (!isSafeID(agentID)) throw new NexumAgentTriggerError("invalid_rule", "Agent 标识无效", agentID)
      reactiveWakeups.set(agentID, enabled)
    },
    ingest: async (input) => {
      validateInput(input)
      const duplicate = deliveries.get(input.deliveryID)
      if (duplicate) return { ...duplicate, duplicate: true }
      if (input.eventType.length > 256) throw new NexumAgentTriggerError("invalid_event", "事件类型过长", input.deliveryID)
      const matchedRules = [...rules.values()].filter((rule) => matches(rule, input))
      matchedRules.forEach((rule) => {
        if (options.taskExists && !options.taskExists(rule.targetTaskID)) {
          throw new NexumAgentTriggerError("unknown_task", "触发目标 Task 不存在", rule.targetTaskID)
        }
      })
      const wakeups: string[] = []
      await Promise.all(matchedRules.map(async (rule) => {
        const id = `trigger:${input.deliveryID}:${rule.id}`
        await inbox.enqueue({
          id,
          recipientTaskID: rule.targetTaskID,
          type: "control",
          payload: {
            deliveryID: input.deliveryID,
            source: input.source,
            eventType: input.eventType,
            ...(input.subject ? { subject: input.subject } : {}),
            ...(input.state ? { state: input.state } : {}),
          },
          idempotencyKey: `trigger:${input.deliveryID}:${rule.id}`,
          createdAt: input.occurredAt,
        })
        if (rule.reactiveWakeup && reactiveWakeups.get(rule.targetAgentID) === true) wakeups.push(rule.targetTaskID)
      }))
      const result = { duplicate: false, deliveryID: input.deliveryID, matchedRules: matchedRules.map((rule) => rule.id), wakeups }
      deliveries.set(input.deliveryID, result)
      return result
    },
  }
}

function matches(rule: AgentTriggerRule, input: AgentTriggerInput): boolean {
  if (rule.kind === "state_change" && !input.subject) throw new NexumAgentTriggerError("invalid_event", "state change 必须包含 subject", input.deliveryID)
  if (rule.kind !== classify(input)) return false
  if (rule.eventType !== input.eventType) return false
  if (rule.subject !== undefined && rule.subject !== input.subject) return false
  if (rule.from !== undefined && rule.from !== (input.from ?? input.actor)) return false
  return true
}

function classify(input: AgentTriggerInput): AgentTriggerRule["kind"] {
  return input.actor !== undefined || input.from !== undefined ? "actor_action" : "state_change"
}

function validateRule(rule: AgentTriggerRule): void {
  if (!isSafeID(rule.id) || !isSafeID(rule.targetTaskID) || !isSafeID(rule.targetAgentID) || !rule.eventType.trim()) {
    throw new NexumAgentTriggerError("invalid_rule", "触发规则标识、事件类型和目标必须有效", rule.id)
  }
  if (rule.kind === "state_change" && rule.from !== undefined) throw new NexumAgentTriggerError("invalid_rule", "state_change 规则不能使用 from 过滤", rule.id)
  if (rule.kind === "actor_action" && rule.from === undefined) throw new NexumAgentTriggerError("invalid_rule", "actor_action 规则必须声明 from 过滤", rule.id)
}

function validateInput(input: AgentTriggerInput): void {
  if (!isSafeID(input.deliveryID) || !isSafeID(input.source) || !input.eventType.trim() || !input.occurredAt) {
    throw new NexumAgentTriggerError("invalid_event", "delivery、source、eventType 和 occurredAt 必须有效", input.deliveryID)
  }
}

function isSafeID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}
