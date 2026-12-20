/** Nexum Core 的结构化 Diff Review 反馈端口与内存参考实现。 */

import {
  NEXUM_REVIEW_FEEDBACK_SIDES,
  NEXUM_REVIEW_FEEDBACK_STATUSES,
  type AgentReviewFeedback,
  type AgentReviewFeedbackDelivery,
  type AgentReviewFeedbackInput,
  type ReviewFeedbackStatus,
} from "@nexum/protocol"

export type NexumAgentReviewFeedbackErrorCode =
  | "invalid_feedback"
  | "duplicate_feedback"
  | "unknown_task"
  | "unknown_session"

export class NexumAgentReviewFeedbackError extends Error {
  constructor(
    readonly code: NexumAgentReviewFeedbackErrorCode,
    message: string,
    readonly feedbackID?: string,
  ) {
    super(message)
    this.name = "NexumAgentReviewFeedbackError"
  }
}

export type NexumAgentReviewFeedbackCreateResult = {
  readonly duplicate: boolean
  readonly feedback: AgentReviewFeedback
  readonly delivery: AgentReviewFeedbackDelivery
}

export interface NexumAgentReviewFeedbackStoreOptions {
  readonly taskExists?: (taskID: string) => boolean
  readonly sessionExists?: (sessionID: string) => boolean
  readonly now?: () => number
}

export interface NexumAgentReviewFeedbackStore {
  readonly create: (input: AgentReviewFeedbackInput) => Promise<NexumAgentReviewFeedbackCreateResult>
  readonly get: (feedbackID: string) => AgentReviewFeedback | undefined
  readonly getDelivery: (feedbackID: string) => AgentReviewFeedbackDelivery | undefined
  readonly snapshot: () => readonly AgentReviewFeedback[]
  readonly deliverySnapshot: () => readonly AgentReviewFeedbackDelivery[]
  readonly setStatus: (feedbackID: string, status: ReviewFeedbackStatus) => AgentReviewFeedback
}

export function createNexumAgentReviewFeedbackStore(options: NexumAgentReviewFeedbackStoreOptions = {}): NexumAgentReviewFeedbackStore {
  const now = options.now ?? Date.now
  const feedback = new Map<string, AgentReviewFeedback>()
  const deliveries = new Map<string, AgentReviewFeedbackDelivery>()
  const signatures = new Map<string, string>()

  return {
    create: async (input) => {
      validateFeedback(input, options)
      const signature = feedbackSignature(input)
      const existing = feedback.get(input.feedbackID)
      if (existing) {
        if (signatures.get(input.feedbackID) !== signature) {
          throw new NexumAgentReviewFeedbackError("duplicate_feedback", "feedback ID 已用于不同反馈", input.feedbackID)
        }
        return {
          duplicate: true,
          feedback: cloneFeedback(existing),
          delivery: cloneDelivery(deliveries.get(input.feedbackID))!,
        }
      }
      const timestamp = input.createdAt ?? new Date(now()).toISOString()
      const created: AgentReviewFeedback = {
        ...input,
        status: "active",
        createdAt: timestamp,
        updatedAt: timestamp,
        ...(input.metadata ? { metadata: { ...input.metadata } } : {}),
      }
      const delivery: AgentReviewFeedbackDelivery = {
        feedbackID: input.feedbackID,
        ...(input.targetTaskID ? { targetTaskID: input.targetTaskID } : {}),
        ...(input.targetSessionID ? { targetSessionID: input.targetSessionID } : {}),
        idempotencyKey: `review-feedback:${input.feedbackID}`,
        status: "pending",
        attempt: 0,
      }
      feedback.set(input.feedbackID, created)
      deliveries.set(input.feedbackID, delivery)
      signatures.set(input.feedbackID, signature)
      return { duplicate: false, feedback: cloneFeedback(created), delivery: cloneDelivery(delivery)! }
    },
    get: (feedbackID) => cloneFeedback(feedback.get(feedbackID)),
    getDelivery: (feedbackID) => cloneDelivery(deliveries.get(feedbackID)),
    snapshot: () => [...feedback.values()].map(cloneFeedback),
    deliverySnapshot: () => [...deliveries.values()].map((delivery) => ({ ...delivery })),
    setStatus: (feedbackID, status) => {
      if (!NEXUM_REVIEW_FEEDBACK_STATUSES.includes(status)) throw new NexumAgentReviewFeedbackError("invalid_feedback", "Review 状态无效", feedbackID)
      const current = feedback.get(feedbackID)
      if (!current) throw new NexumAgentReviewFeedbackError("invalid_feedback", "feedback 不存在", feedbackID)
      const updated = { ...current, status, updatedAt: new Date(now()).toISOString() }
      feedback.set(feedbackID, updated)
      return cloneFeedback(updated)
    },
  }
}

function validateFeedback(input: AgentReviewFeedbackInput, options: NexumAgentReviewFeedbackStoreOptions): void {
  if (!isSafeID(input.feedbackID)) throw new NexumAgentReviewFeedbackError("invalid_feedback", "feedbackID 无效", input.feedbackID)
  if (!input.targetTaskID && !input.targetSessionID) throw new NexumAgentReviewFeedbackError("invalid_feedback", "必须绑定 targetTaskID 或 targetSessionID", input.feedbackID)
  if (input.targetTaskID !== undefined) {
    if (!isSafeID(input.targetTaskID)) throw new NexumAgentReviewFeedbackError("invalid_feedback", "targetTaskID 无效", input.feedbackID)
    if (options.taskExists && !options.taskExists(input.targetTaskID)) throw new NexumAgentReviewFeedbackError("unknown_task", "Review 目标 Task 不存在", input.feedbackID)
  }
  if (input.targetSessionID !== undefined) {
    if (!isSafeID(input.targetSessionID)) throw new NexumAgentReviewFeedbackError("invalid_feedback", "targetSessionID 无效", input.feedbackID)
    if (options.sessionExists && !options.sessionExists(input.targetSessionID)) throw new NexumAgentReviewFeedbackError("unknown_session", "Review 目标 Session 不存在", input.feedbackID)
  }
  if (!isRelativeFilePath(input.filePath) || input.filePath.length > 1024) throw new NexumAgentReviewFeedbackError("invalid_feedback", "filePath 必须是安全的相对路径", input.feedbackID)
  if (!isRevision(input.baseRevision) || !isRevision(input.headRevision)) throw new NexumAgentReviewFeedbackError("invalid_feedback", "baseRevision 和 headRevision 必须有效", input.feedbackID)
  if (!NEXUM_REVIEW_FEEDBACK_SIDES.includes(input.side)) throw new NexumAgentReviewFeedbackError("invalid_feedback", "side 必须是 base 或 head", input.feedbackID)
  if (!isLine(input.startLine) || !isLine(input.endLine) || input.endLine < input.startLine) throw new NexumAgentReviewFeedbackError("invalid_feedback", "行区间必须是有效的正整数范围", input.feedbackID)
  if (!input.body.trim() || input.body.length > 32_000) throw new NexumAgentReviewFeedbackError("invalid_feedback", "body 必须是非空文本且不超过 32000 字符", input.feedbackID)
  if (input.context !== undefined && input.context.length > 32_000) throw new NexumAgentReviewFeedbackError("invalid_feedback", "context 不能超过 32000 字符", input.feedbackID)
  if (input.createdAt !== undefined && Number.isNaN(Date.parse(input.createdAt))) throw new NexumAgentReviewFeedbackError("invalid_feedback", "createdAt 必须是有效时间", input.feedbackID)
}

function feedbackSignature(input: AgentReviewFeedbackInput): string {
  return JSON.stringify(input)
}

function cloneFeedback(feedback: AgentReviewFeedback | undefined): AgentReviewFeedback {
  if (!feedback) throw new NexumAgentReviewFeedbackError("invalid_feedback", "feedback 不存在")
  return { ...feedback, ...(feedback.metadata ? { metadata: { ...feedback.metadata } } : {}) }
}

function cloneDelivery(delivery: AgentReviewFeedbackDelivery | undefined): AgentReviewFeedbackDelivery | undefined {
  return delivery ? { ...delivery } : undefined
}

function isSafeID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}

function isRelativeFilePath(value: string): boolean {
  return value.length > 0 && !value.startsWith("/") && !value.startsWith("\\") && !value.split(/[\\/]/u).includes("..")
}

function isRevision(value: string): boolean {
  return value.trim().length > 0 && value.length <= 256
}

function isLine(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 1_000_000
}
