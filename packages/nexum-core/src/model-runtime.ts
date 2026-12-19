/** Nexum Core 的角色感知模型运行时解析端口。 */

import type { ModelPort } from "./index.js"
import type { NexumModelSnapshot } from "./model-snapshot.js"

/** Session 可选择的模型运行角色。 */
export type NexumModelRuntimeRole = "llm" | "multimodal"

/** 运行边界解析模型所需的安全输入。 */
export interface NexumModelRuntimeRequest {
  readonly role: NexumModelRuntimeRole
  readonly snapshot: NexumModelSnapshot
}

/**
 * 按角色和已冻结快照解析具体 ModelPort 的 Core 端口。
 *
 * 实现层负责校验快照的配置摘要和适配器身份；解析失败时不得回退到默认模型。
 */
export interface NexumModelRuntimePort {
  readonly resolve: (input: NexumModelRuntimeRequest) => Promise<ModelPort>
}
