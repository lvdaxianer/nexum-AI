/** Nexum Chat Runtime 幂等请求的领域端口。 */

export type NexumIdempotencyOperation = "prompt" | "continue" | "fork" | "prompt_queue" | "goal" | "interaction"

export type NexumIdempotencyStatus = "pending" | "accepted" | "completed" | "failed" | "cancelled" | "expired"

export type NexumIdempotencyRecord = {
  readonly operation: NexumIdempotencyOperation
  readonly scope: string
  readonly key: string
  readonly requestHash: string
  readonly status: NexumIdempotencyStatus
  readonly executionID?: string
  readonly targetSessionID?: string
  readonly response?: Record<string, unknown>
  readonly errorCode?: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumIdempotencyClaimInput = Pick<NexumIdempotencyRecord, "operation" | "scope" | "key" | "requestHash"> & {
  readonly executionID?: string
  readonly targetSessionID?: string
}

export type NexumIdempotencySettleInput = NexumIdempotencyClaimInput & {
  readonly status: Exclude<NexumIdempotencyStatus, "pending" | "expired">
  readonly response?: Record<string, unknown>
  readonly errorCode?: string
}

export type NexumIdempotencyClaimResult =
  | { readonly created: true; readonly record: NexumIdempotencyRecord }
  | { readonly created: false; readonly record: NexumIdempotencyRecord }
  | { readonly created: false; readonly conflict: true; readonly record: NexumIdempotencyRecord }

/** 幂等 Store 的输入端口；适配器负责 claim 的原子性和重启后的读取。 */
export interface NexumIdempotencyStore {
  readonly get: (input: Pick<NexumIdempotencyClaimInput, "operation" | "scope" | "key">) => Promise<NexumIdempotencyRecord | undefined>
  readonly claim: (input: NexumIdempotencyClaimInput) => Promise<NexumIdempotencyClaimResult>
  readonly settle: (input: NexumIdempotencySettleInput) => Promise<NexumIdempotencyRecord>
  readonly deleteSession: (sessionID: string) => Promise<void>
}
