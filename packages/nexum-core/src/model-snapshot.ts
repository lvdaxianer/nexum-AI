/** Nexum Chat Runtime 的 Session 模型配置快照领域端口。 */

import type {
  NexumModelAdapterID,
  NexumModelCapability,
  NexumModelInputModality,
  NexumModelOutputModality,
  NexumModelPresetID,
  NexumModelType,
} from "./model.js"
import type { NexumModelProtocolID } from "./model-protocol.js"

/** 固定在 Session 上的安全模型配置身份，不包含任何模型凭据。 */
export interface NexumModelSnapshot {
  readonly modelID: string
  readonly adapterID?: NexumModelAdapterID
  readonly presetID?: NexumModelPresetID
  /**
   * 旧 Session 快照可能缺失；缺失时按兼容协议解析。
   */
  readonly protocol?: NexumModelProtocolID
  readonly kind: "llm" | "multimodal"
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly configDigest: string
}

/** 模型快照解析端口；执行阶段必须按快照解析，不得静默回退到新默认模型。 */
export interface NexumModelSnapshotPort {
  readonly capture: (modelID?: string) => Promise<NexumModelSnapshot | undefined>
  readonly resolve: (snapshot: NexumModelSnapshot) => Promise<{ readonly available: boolean; readonly credential?: string }>
}
