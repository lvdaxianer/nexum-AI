import type { NexumOrchestrationExecution } from "./orchestration-plan.js"

/** 可持久化的编排计划记录。 */
export interface NexumOrchestrationExecutionRecord {
  readonly planID: string
  readonly fingerprint: string
  readonly execution: NexumOrchestrationExecution
}

/** 编排计划快照存储端口；claim 必须保证同一 planID 的原子幂等。 */
export interface NexumOrchestrationStore {
  readonly list: () => Promise<readonly NexumOrchestrationExecutionRecord[]>
  readonly get: (planID: string) => Promise<NexumOrchestrationExecutionRecord | undefined>
  readonly claim: (input: {
    readonly planID: string
    readonly fingerprint: string
    readonly execution: NexumOrchestrationExecution
  }) => Promise<{
    readonly created: boolean
    readonly conflict: boolean
    readonly record: NexumOrchestrationExecutionRecord
  }>
  readonly update: (record: NexumOrchestrationExecutionRecord) => Promise<void>
  readonly deleteSession: (sessionID: string) => Promise<void>
}
