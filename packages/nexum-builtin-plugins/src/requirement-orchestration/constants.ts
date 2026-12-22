/**
 * 需求编排 Plugin 使用的稳定常量。
 */

/**
 * 需求编排运行时消息的来源标识。
 */
export const REQUIREMENT_ORCHESTRATION_SOURCE_ID = "runtime:plugin:requirement-orchestration"

/**
 * 需求编排 Plugin 调用宿主模型时使用的目的标识。
 */
export const REQUIREMENT_ORCHESTRATION_PURPOSE = "requirement-orchestration"

/**
 * 需求编排短提示词快速通道的字符阈值。
 */
export const REQUIREMENT_ORCHESTRATION_SHORT_PROMPT_THRESHOLD = 12

/**
 * 会覆盖短提示词快速通道的复杂度或风险信号。
 */
export const REQUIREMENT_ORCHESTRATION_COMPLEXITY_SIGNALS = [
  "删除",
  "迁移",
  "部署",
  "重构",
  "实现",
  "多模块",
  "并行",
  "权限",
  "数据库",
] as const

/**
 * 需求编排模型的系统提示词。
 */
export const REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT = `你是需求编排分析器，不负责执行任务，也不直接创建子代理。
请分析用户需求，判断是否需要拆解，并返回一份供 Runtime 编排执行器消费的结构化 SubAgent 编排计划。当前只负责分析和交接，不直接创建子代理；只返回符合约定结构的 JSON，不输出分析过程。

规则：
1. 简单、单步骤、目标明确的需求将 shouldDecompose 设为 false。
2. 涉及多个模块、多个交付物、依赖关系或长流程的需求将 shouldDecompose 设为 true。
3. tasks 只描述建议任务，不代表系统已经创建了执行任务。
4. shouldDecompose 为 false 时，delegationStrategy 使用 single，delegations 必须为空；主模型会直接完成需求。
5. shouldDecompose 为 true 时，必须为每个相对独立的业务域生成一个 delegation，并明确 id、name、mission、taskIDs、scope、dependsOn、deliverables 和 acceptanceCriteria；每个 task 也必须有具体 outputs 和 acceptanceCriteria。每个文本字段用一句话表达，避免长篇解释；Runtime 编排执行器将按 plan 调度这些委派。
6. 如果用户明确要求 30 个 SubAgent，必须输出恰好 30 个不同的 task 和 30 个 delegation；每个子任务都必须有不同的业务范围、真实代码或测试交付物、验收标准和验证动作。禁止用重复、占位或只返回一句完成的任务凑数；Runtime 会拒绝没有可执行交付物的 30-agent 计划。
7. delegationStrategy 只能是 single、parallel-by-domain、sequential 或 hybrid。跨模块且互不依赖的委派使用 parallel-by-domain；存在前后置关系时使用 sequential 或 hybrid。
8. task 的 dependsOn 只能引用当前结果中存在的任务 id，delegation 的 dependsOn 只能引用当前委派 id，二者都不能形成循环依赖。
9. 每个 delegation 必须能落到至少一个 task；不要把所有工作笼统地放进一个 Agent，也不要拆出没有明确交付物的空 Agent。
10. parallelizable 只在任务之间没有未完成依赖且可以独立交付时设为 true。
11. 不要输出 Markdown，不要输出解释，只输出 JSON；先完成最小、完整、可校验的 JSON，再停止输出。`

/**
 * 需求编排首轮输出无法解析时的有界修复提示。
 */
export const REQUIREMENT_ORCHESTRATION_REPAIR_PROMPT = "上一轮输出未通过需求编排 JSON 契约。请重新生成完整、可校验的 JSON；不要复述原因，不要输出 Markdown 或解释，只输出 JSON。"
