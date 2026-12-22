import type { RequirementOrchestrationResult } from "./types.ts"

/**
 * 将结构化需求编排结果格式化为主模型可消费的运行时提示词。
 *
 * @param result - 已完成校验的需求编排结果
 * @returns 可注入 Coding Loop 的提示词
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
export function formatRequirementOrchestrationPrompt(result: RequirementOrchestrationResult, continuation = false): string {
  return [
    continuation
      ? "这是 Runtime 自动唤醒的子任务结算续跑，不是新的用户需求，也不是可以直接结束的回执处理：必须读取已有计划、子任务状态和工作区证据，保留已完成编号，只继续调度尚未完成的任务。子任务只返回空文本、没有提交、没有交付物或验收证据时，一律视为未完成并重派/恢复；不得把回执当作完成依据。只要 30 个委派没有逐一完成并核验，就不能结束父任务、不能回复无需拆解，也不能等待用户再次发送。"
      : "",
    "当前任务经过需求编排分析：",
    `任务复杂度：${formatComplexity(result.complexity)}`,
    `任务摘要：${result.summary}`,
    formatSection("核心目标", result.goals),
    formatSection("任务约束", result.constraints),
    formatSection("分析假设", result.assumptions),
    formatSection("交付物", result.deliverables),
    formatTasks(result),
    formatSection("风险", result.risks),
    formatSection("待确认信息", result.missingInformation),
    formatDelegations(result),
    `执行建议：${result.executionPrompt}`,
    result.shouldDecompose
      ? "Runtime 编排执行器将按以上 plan 调度委派；当前消息只用于说明计划，主模型不应把它当作执行结果。"
      : "当前需求不需要拆分，Runtime 不生成编排计划，主模型直接完成需求。",
  ].filter((line) => line.length > 0).join("\n")
}

/**
 * 将复杂度枚举转换成中文。
 *
 * @param complexity - 需求复杂度
 * @returns 复杂度的中文展示值
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function formatComplexity(complexity: RequirementOrchestrationResult["complexity"]): string {
  return { low: "低", medium: "中", high: "高" }[complexity]
}

/**
 * 格式化非空列表区块。
 *
 * @param title - 区块标题
 * @param items - 区块条目
 * @returns 格式化后的区块，空列表返回空字符串
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function formatSection(title: string, items: readonly string[]): string {
  if (items.length === 0) return ""
  return `${title}：\n${items.map((item) => `- ${item}`).join("\n")}`
}

/**
 * 格式化任务和任务依赖。
 *
 * @param result - 已完成校验的需求编排结果
 * @returns 任务清单文本
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function formatTasks(result: RequirementOrchestrationResult): string {
  if (result.tasks.length === 0) return ""
  return [
    "建议任务：",
    ...result.tasks.map((task) => {
      const dependencies = task.dependsOn.length > 0 ? `；依赖：${task.dependsOn.join(", ")}` : ""
      const parallel = task.parallelizable ? "；可并行" : "；需按依赖执行"
      const inputs = task.inputs.length > 0 ? `；输入：${task.inputs.join("、")}` : ""
      const outputs = task.outputs.length > 0 ? `；输出：${task.outputs.join("、")}` : ""
      const acceptance = task.acceptanceCriteria.length > 0 ? `；验收：${task.acceptanceCriteria.join("、")}` : ""
      return `${task.id}：${task.title} - ${task.description}；优先级：${task.priority}${dependencies}${parallel}${inputs}${outputs}${acceptance}`
    }),
  ].join("\n")
}

/**
 * 格式化供主模型理解的 SubAgent 委派计划说明。
 *
 * @param result - 已完成校验的需求编排结果
 * @returns 委派指令文本
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
function formatDelegations(result: RequirementOrchestrationResult): string {
  if (!result.shouldDecompose) return "SubAgent 编排指令：\n当前需求不需要拆分。"
  return [
    "SubAgent 编排指令：",
    `委派策略：${result.delegationStrategy}`,
    `计划规模：${result.delegations.length} 个 SubAgent；每个委派都必须结算并提供交付物与验收证据，未全部完成不得结束目标。`,
    ...result.delegations.map((delegation) => [
      `Agent ${delegation.id}（${delegation.name}）：`,
      `- 目标：${delegation.mission}`,
      `- 负责任务：${delegation.taskIDs.join("、")}`,
      `- 工作范围：${delegation.scope.join("、")}`,
      `- 依赖：${delegation.dependsOn.length > 0 ? delegation.dependsOn.join("、") : "无"}`,
      `- 交付物：${delegation.deliverables.join("、")}`,
      `- 验收标准：${delegation.acceptanceCriteria.join("、")}`,
    ].join("\n")),
  ].join("\n")
}
