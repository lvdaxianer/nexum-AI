import type { RequirementOrchestrationResult } from "./types.ts"

/**
 * 将结构化需求编排结果格式化为主模型可消费的运行时提示词。
 *
 * @param result - 已完成校验的需求编排结果
 * @returns 可注入 Coding Loop 的提示词
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
export function formatRequirementOrchestrationPrompt(result: RequirementOrchestrationResult): string {
  return [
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
      ? "主模型必须根据以上编排启动 SubAgent，而不是只输出计划；按委派依赖拓扑分批调度，只并发执行当前无未完成依赖的委派，避免一次性启动全部委派导致运行时过载。启动前将每个委派的任务、范围、依赖、交付物和验收标准传给对应 SubAgent；等待每个委派返回真实结果后再推进依赖委派，遇到超时或无响应时按相同任务重试一次，仍失败则由主模型接管并记录原因；所有委派收敛后由主模型汇总、验证并继续完成主任务，不得只输出计划或把未完成委派标记为完成。"
      : "当前需求不需要拆分，不要启动 SubAgent，直接完成需求。",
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
 * 格式化主模型必须执行的 SubAgent 委派计划。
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
