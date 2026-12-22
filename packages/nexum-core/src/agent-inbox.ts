/**
 * Nexum Core 的 Durable Inbox 端口与内存参考实现。
 *
 * 生产环境可把同一端口接到数据库；Core 只依赖 claim/ack/retry 语义，
 * 不会因为消费者正在执行一个原子 step 而强行打断它。
 */

import type { AgentInboxMessage, AgentInboxMessageType, AgentInboxPayload } from "@nexum/protocol"

export type NexumAgentInboxErrorCode =
  | "invalid_message"
  | "duplicate_message"
  | "unknown_message"
  | "invalid_ack"
  | "invalid_retry"

export class NexumAgentInboxError extends Error {
  constructor(
    readonly code: NexumAgentInboxErrorCode,
    message: string,
    readonly messageID?: string,
  ) {
    super(message)
    this.name = "NexumAgentInboxError"
  }
}

export type NexumAgentInboxEnqueueInput = {
  readonly id: string
  readonly recipientTaskID: string
  readonly senderTaskID?: string
  readonly senderDispatchID?: string
  readonly type: AgentInboxMessageType
  readonly payload: AgentInboxPayload
  readonly idempotencyKey: string
  readonly createdAt?: string
  readonly availableAt?: string
}

export interface NexumAgentInboxStore {
  readonly enqueue: (input: NexumAgentInboxEnqueueInput) => Promise<AgentInboxMessage>
  readonly read: (recipientTaskID: string, limit?: number) => Promise<readonly AgentInboxMessage[]>
  readonly claim: (recipientTaskID: string) => Promise<AgentInboxMessage | undefined>
  readonly ack: (messageID: string) => Promise<AgentInboxMessage>
  readonly fail: (messageID: string, failureCode?: string) => Promise<AgentInboxMessage>
  readonly get: (messageID: string) => Promise<AgentInboxMessage | undefined>
  readonly snapshot: () => readonly AgentInboxMessage[]
}

export interface NexumAgentInboxStoreOptions {
  readonly initial?: readonly AgentInboxMessage[]
  readonly now?: () => number
  readonly leaseMs?: number
  readonly maxAttempts?: number
}

export function createNexumAgentInboxStore(options: NexumAgentInboxStoreOptions = {}): NexumAgentInboxStore {
  const now = options.now ?? Date.now
  const leaseMs = normalizePositive(options.leaseMs, 30_000)
  const maxAttempts = normalizePositive(options.maxAttempts, 3)
  const messages = new Map<string, AgentInboxMessage>()
  const keys = new Map<string, string>()
  const signatures = new Map<string, string>()
  const sequences = new Map<string, number>()

  options.initial?.forEach((message) => {
    validateMessage(message)
    messages.set(message.id, { ...message })
    const key = inboxKey(message.recipientTaskID, message.idempotencyKey)
    keys.set(key, message.id)
    signatures.set(key, messageSignature(message))
    sequences.set(message.recipientTaskID, Math.max(sequences.get(message.recipientTaskID) ?? 0, message.sequence))
  })

  return {
    enqueue: async (input) => enqueue(messages, keys, signatures, sequences, input, now),
    read: async (recipientTaskID, limit) => readMessages(messages, recipientTaskID, now, limit),
    claim: async (recipientTaskID) => claimMessage(messages, recipientTaskID, now, leaseMs, maxAttempts),
    ack: async (messageID) => acknowledgeMessage(messages, messageID),
    fail: async (messageID, failureCode) => failMessage(messages, messageID, failureCode, now, maxAttempts),
    get: async (messageID) => cloneMessage(messages.get(messageID)),
    snapshot: () => [...messages.values()].map((message) => ({ ...message, payload: { ...message.payload } })),
  }
}

async function enqueue(
  messages: Map<string, AgentInboxMessage>,
  keys: Map<string, string>,
  signatures: Map<string, string>,
  sequences: Map<string, number>,
  input: NexumAgentInboxEnqueueInput,
  now: () => number,
): Promise<AgentInboxMessage> {
  validateInput(input)
  const key = inboxKey(input.recipientTaskID, input.idempotencyKey)
  const existingID = keys.get(key)
  if (existingID) {
    if (signatures.get(key) !== messageSignature(input)) {
      throw new NexumAgentInboxError("duplicate_message", "Inbox 幂等键已用于不同消息", existingID)
    }
    return cloneMessage(messages.get(existingID))!
  }
  if (messages.has(input.id)) throw new NexumAgentInboxError("duplicate_message", "Inbox 消息 ID 已存在", input.id)
  const sequence = (sequences.get(input.recipientTaskID) ?? 0) + 1
  const message: AgentInboxMessage = {
    ...input,
    sequence,
    status: "pending",
    attempt: 0,
    createdAt: input.createdAt ?? new Date(now()).toISOString(),
    availableAt: input.availableAt ?? new Date(now()).toISOString(),
    payload: { ...input.payload },
  }
  messages.set(message.id, message)
  keys.set(key, message.id)
  signatures.set(key, messageSignature(input))
  sequences.set(input.recipientTaskID, sequence)
  return cloneMessage(message)!
}

function readMessages(
  messages: Map<string, AgentInboxMessage>,
  recipientTaskID: string,
  now: () => number,
  limit = 100,
): readonly AgentInboxMessage[] {
  const current = now()
  return [...messages.values()]
    .filter((message) => message.recipientTaskID === recipientTaskID && message.status === "pending" && Date.parse(message.availableAt) <= current)
    .sort((left, right) => left.sequence - right.sequence)
    .slice(0, Math.max(1, Math.floor(limit)))
    .map((message) => cloneMessage(message)!)
}

function claimMessage(
  messages: Map<string, AgentInboxMessage>,
  recipientTaskID: string,
  now: () => number,
  leaseMs: number,
  maxAttempts: number,
): AgentInboxMessage | undefined {
  const current = now()
  const expired = [...messages.values()]
    .filter((message) => message.recipientTaskID === recipientTaskID && message.status === "processing" && Date.parse(message.leaseUntil ?? "") <= current)
  expired.forEach((message) => {
    messages.set(message.id, message.attempt >= maxAttempts ? { ...message, status: "failed", failureCode: "lease_expired" } : { ...message, status: "pending", availableAt: new Date(current).toISOString() })
  })
  const next = [...messages.values()]
    .filter((message) => message.recipientTaskID === recipientTaskID && message.status === "pending" && Date.parse(message.availableAt) <= current)
    .sort((left, right) => left.sequence - right.sequence)[0]
  if (!next) return undefined
  const claimed: AgentInboxMessage = {
    ...next,
    status: "processing",
    attempt: next.attempt + 1,
    leaseUntil: new Date(current + leaseMs).toISOString(),
  }
  messages.set(claimed.id, claimed)
  return cloneMessage(claimed)
}

function acknowledgeMessage(messages: Map<string, AgentInboxMessage>, messageID: string): AgentInboxMessage {
  const message = requireMessage(messages, messageID)
  if (message.status === "acked") return cloneMessage(message)!
  if (message.status !== "processing") throw new NexumAgentInboxError("invalid_ack", "只有 processing 消息可以 ack", messageID)
  const acked = { ...message, status: "acked" as const, ackedAt: new Date().toISOString(), leaseUntil: undefined }
  messages.set(messageID, acked)
  return cloneMessage(acked)!
}

function failMessage(
  messages: Map<string, AgentInboxMessage>,
  messageID: string,
  failureCode: string | undefined,
  now: () => number,
  maxAttempts: number,
): AgentInboxMessage {
  const message = requireMessage(messages, messageID)
  if (message.status !== "processing") throw new NexumAgentInboxError("invalid_retry", "只有 processing 消息可以 retry", messageID)
  const failed = message.attempt >= maxAttempts
    ? { ...message, status: "failed" as const, failureCode: failureCode ?? "consumer_failed", leaseUntil: undefined }
    : { ...message, status: "pending" as const, availableAt: new Date(now()).toISOString(), leaseUntil: undefined, ...(failureCode ? { failureCode } : {}) }
  messages.set(messageID, failed)
  return cloneMessage(failed)!
}

function requireMessage(messages: Map<string, AgentInboxMessage>, messageID: string): AgentInboxMessage {
  const message = messages.get(messageID)
  if (!message) throw new NexumAgentInboxError("unknown_message", "Inbox 消息不存在", messageID)
  return message
}

function validateInput(input: NexumAgentInboxEnqueueInput): void {
  if (!isSafeID(input.id) || !isSafeID(input.recipientTaskID) || !isSafeID(input.idempotencyKey)) {
    throw new NexumAgentInboxError("invalid_message", "Inbox 消息标识无效")
  }
  if (input.senderTaskID !== undefined && !isSafeID(input.senderTaskID)) throw new NexumAgentInboxError("invalid_message", "发送方 Task 标识无效")
  if (input.senderDispatchID !== undefined && !isSafeID(input.senderDispatchID)) throw new NexumAgentInboxError("invalid_message", "发送方 Dispatch 标识无效")
}

function validateMessage(message: AgentInboxMessage): void {
  validateInput(message)
  if (message.sequence < 1 || message.attempt < 0) throw new NexumAgentInboxError("invalid_message", "Inbox 消息序号无效", message.id)
}

function messageSignature(input: Pick<NexumAgentInboxEnqueueInput, "type" | "payload">): string {
  return JSON.stringify([input.type, input.payload])
}

function inboxKey(recipientTaskID: string, idempotencyKey: string): string {
  return `${recipientTaskID}:${idempotencyKey}`
}

function cloneMessage(message: AgentInboxMessage | undefined): AgentInboxMessage | undefined {
  return message ? { ...message, payload: { ...message.payload } } : undefined
}

function normalizePositive(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && value !== undefined && value > 0 ? Math.floor(value) : fallback
}

function isSafeID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}
