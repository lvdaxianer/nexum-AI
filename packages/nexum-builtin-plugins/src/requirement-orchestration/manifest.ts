import type { NexumPluginManifest } from "@nexum/core"

/**
 * 需求编排 Plugin 的公开 Manifest。
 */
export const requirementOrchestrationManifest: NexumPluginManifest = {
  id: "requirement-orchestration",
  version: "1.0.0",
  description: "分析复杂用户需求并生成结构化执行建议",
  routing: { intents: [], examples: [], keywords: [] },
  exports: [{
    id: "requirement-orchestration.loop",
    kind: "loop-hook",
    description: "在 Coding Loop 中执行需求编排",
  }],
  permissions: [],
}
