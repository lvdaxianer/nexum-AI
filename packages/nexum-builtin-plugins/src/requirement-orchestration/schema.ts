import type {
  RequirementDelegation,
  RequirementDelegationStrategy,
  RequirementOrchestrationResult,
  RequirementTask,
  RequirementTaskPriority,
} from "./types.ts"

const MAX_TASK_COUNT = 64
const MAX_TEXT_LENGTH = 4_000
const COMPLEXITIES: readonly RequirementOrchestrationResult["complexity"][] = ["low", "medium", "high"]
const PRIORITIES: readonly RequirementTaskPriority[] = ["low", "medium", "high", "critical"]
const DELEGATION_STRATEGIES: readonly RequirementDelegationStrategy[] = ["single", "parallel-by-domain", "sequential", "hybrid"]

/**
 * 校验并复制未知的需求编排结果。
 *
 * @param input - 模型返回的未知 JSON 值
 * @returns 类型安全的需求编排结果
 * @throws {Error} 结果不符合结构化契约时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
export function parseRequirementOrchestrationResult(input: unknown): RequirementOrchestrationResult {
  const record = requireRecord(input, "需求编排结果")
  const tasks = readTasks(record.tasks)
  validateDependencies(tasks)
  const shouldDecompose = requireBoolean(record.shouldDecompose, "shouldDecompose")
  const delegations = readDelegations(record.delegations)
  validateDelegations(delegations, tasks, shouldDecompose)
  validateActionableDecomposition(tasks, delegations, shouldDecompose)
  return {
    version: requireLiteral(record.version, "1", "version"),
    shouldDecompose,
    complexity: requireEnum(record.complexity, COMPLEXITIES, "complexity"),
    summary: requireText(record.summary, "summary"),
    goals: readTextList(record.goals, "goals"),
    constraints: readTextList(record.constraints, "constraints"),
    assumptions: readTextList(record.assumptions, "assumptions"),
    deliverables: readTextList(record.deliverables, "deliverables"),
    tasks,
    risks: readTextList(record.risks, "risks"),
    missingInformation: readTextList(record.missingInformation, "missingInformation"),
    executionPrompt: requireText(record.executionPrompt, "executionPrompt"),
    delegationStrategy: requireEnum(record.delegationStrategy, DELEGATION_STRATEGIES, "delegationStrategy"),
    delegations,
  }
}

/**
 * 解析模型可能包裹在 Markdown 代码块中的 JSON 响应。
 *
 * @param text - 模型原始文本
 * @returns 类型安全的需求编排结果
 * @throws {Error} 文本不是合法 JSON 或结果契约无效时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
export function parseRequirementOrchestrationResponse(text: string): RequirementOrchestrationResult {
  const candidate = extractJsonCandidate(text)
  let parsed: unknown
  try {
    parsed = JSON.parse(candidate) as unknown
  } catch {
    throw new Error("需求编排模型返回的 JSON 无效")
  }
  return parseRequirementOrchestrationResult(parsed)
}

/**
 * 将格式化函数从 Schema subpath 透出，方便消费者只引入一个契约入口。
 */
export { formatRequirementOrchestrationPrompt } from "./formatter.ts"

/**
 * 读取并校验任务列表。
 *
 * @param input - 未知任务列表
 * @returns 已校验的任务列表
 * @throws {Error} 输入不是受限任务列表时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function readTasks(input: unknown): readonly RequirementTask[] {
  if (!Array.isArray(input) || input.length > MAX_TASK_COUNT) throw new Error("任务列表无效或超出数量限制")
  return input.map((item) => readTask(item))
}

/**
 * 读取并校验单个任务。
 *
 * @param input - 未知任务对象
 * @returns 已校验的任务
 * @throws {Error} 输入不是合法任务时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function readTask(input: unknown): RequirementTask {
  const record = requireRecord(input, "任务")
  return {
    id: requireText(record.id, "task.id"),
    title: requireText(record.title, "task.title"),
    description: requireText(record.description, "task.description"),
    dependsOn: readTextList(record.dependsOn, "task.dependsOn"),
    parallelizable: requireBoolean(record.parallelizable, "task.parallelizable"),
    inputs: readTextList(record.inputs, "task.inputs"),
    outputs: readTextList(record.outputs, "task.outputs"),
    acceptanceCriteria: readTextList(record.acceptanceCriteria, "task.acceptanceCriteria"),
    priority: requireEnum(record.priority, PRIORITIES, "task.priority"),
  }
}

/**
 * 读取并校验 SubAgent 委派列表。
 *
 * @param input - 未知委派列表
 * @returns 已完成字段校验的委派列表
 * @throws {Error} 输入不是合法委派列表时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
function readDelegations(input: unknown): readonly RequirementDelegation[] {
  if (!Array.isArray(input) || input.length > MAX_TASK_COUNT) throw new Error("委派列表无效或超出数量限制")
  return input.map((item) => {
    const record = requireRecord(item, "委派")
    return {
      id: requireText(record.id, "delegation.id"),
      name: requireText(record.name, "delegation.name"),
      mission: requireText(record.mission, "delegation.mission"),
      taskIDs: readTextList(record.taskIDs, "delegation.taskIDs"),
      scope: readTextList(record.scope, "delegation.scope"),
      dependsOn: readTextList(record.dependsOn, "delegation.dependsOn"),
      deliverables: readTextList(record.deliverables, "delegation.deliverables"),
      acceptanceCriteria: readTextList(record.acceptanceCriteria, "delegation.acceptanceCriteria"),
    }
  })
}

/**
 * 确认 SubAgent 委派引用任务和委派自身均合法，且委派依赖无环。
 *
 * @param delegations - 已完成字段校验的委派列表
 * @param tasks - 已完成字段校验的任务列表
 * @param shouldDecompose - 是否应拆分需求
 * @throws {Error} 委派引用无效、重复、成环或与拆分结论矛盾时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
function validateDelegations(
  delegations: readonly RequirementDelegation[],
  tasks: readonly RequirementTask[],
  shouldDecompose: boolean,
): void {
  if (!shouldDecompose && delegations.length > 0) throw new Error("简单需求不能包含 SubAgent 委派")
  if (shouldDecompose && delegations.length === 0) throw new Error("复杂需求必须包含 SubAgent 委派")
  const delegationIDs = new Set(delegations.map((delegation) => delegation.id))
  if (delegationIDs.size !== delegations.length) throw new Error("委派 id 重复")
  const taskIDs = new Set(tasks.map((task) => task.id))
  delegations.flatMap((delegation) => delegation.taskIDs).forEach((taskID) => {
    if (!taskIDs.has(taskID)) throw new Error("委派计划引用的任务不存在")
  })
  delegations.flatMap((delegation) => delegation.dependsOn).forEach((dependency) => {
    if (!delegationIDs.has(dependency)) throw new Error("委派依赖不存在")
  })
  const delegationByID = new Map(delegations.map((delegation) => [delegation.id, delegation]))
  const visited = new Set<string>()
  delegations.forEach((delegation) => visitDelegation(delegation.id, delegationByID, visited, new Set<string>()))
}

/**
 * 确认需要拆解的需求包含真实交付物和可执行验收条件。
 *
 * @param tasks - 已完成字段校验的任务列表
 * @param delegations - 已完成字段校验的委派列表
 * @param shouldDecompose - 是否应拆分需求
 * @throws {Error} 拆解计划缺少输出、范围、交付物或验收标准时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateActionableDecomposition(
  tasks: readonly RequirementTask[],
  delegations: readonly RequirementDelegation[],
  shouldDecompose: boolean,
): void {
  if (!shouldDecompose) return
  if (tasks.some((task) => task.outputs.length === 0 || task.acceptanceCriteria.length === 0)) throw new Error("复杂需求任务必须包含输出和验收标准")
  const coveredTaskIDs = new Set(delegations.flatMap((delegation) => delegation.taskIDs))
  if (tasks.some((task) => !coveredTaskIDs.has(task.id))) throw new Error("复杂需求存在未被委派覆盖的任务")
  if (delegations.some((delegation) => delegation.scope.length === 0 || delegation.deliverables.length === 0 || delegation.acceptanceCriteria.length === 0)) {
    throw new Error("复杂需求委派必须包含工作范围、交付物和验收标准")
  }
}

/**
 * 深度优先检查委派依赖是否形成循环。
 *
 * @param delegationID - 当前委派 ID
 * @param delegationByID - 委派索引
 * @param visited - 已完成访问的委派 ID
 * @param visiting - 当前递归路径中的委派 ID
 * @throws {Error} 委派依赖形成循环或依赖不存在时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
function visitDelegation(
  delegationID: string,
  delegationByID: ReadonlyMap<string, RequirementDelegation>,
  visited: Set<string>,
  visiting: Set<string>,
): void {
  if (visited.has(delegationID)) return
  if (visiting.has(delegationID)) throw new Error("委派依赖形成循环")
  const delegation = delegationByID.get(delegationID)
  if (!delegation) throw new Error("委派依赖不存在")
  visiting.add(delegationID)
  delegation.dependsOn.forEach((dependency) => visitDelegation(dependency, delegationByID, visited, visiting))
  visiting.delete(delegationID)
  visited.add(delegationID)
}

/**
 * 确认任务 ID 唯一且所有依赖都能解析。
 *
 * @param tasks - 已完成字段校验的任务列表
 * @throws {Error} 任务 ID 重复、依赖不存在或依赖成环时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function validateDependencies(tasks: readonly RequirementTask[]): void {
  const ids = new Set(tasks.map((task) => task.id))
  if (ids.size !== tasks.length) throw new Error("任务 id 重复")
  tasks.flatMap((task) => task.dependsOn).forEach((dependency) => {
    if (!ids.has(dependency)) throw new Error("任务依赖不存在")
  })
  const taskByID = new Map(tasks.map((task) => [task.id, task]))
  const visited = new Set<string>()
  tasks.forEach((task) => visitTask(task.id, taskByID, visited, new Set<string>()))
}

/**
 * 深度优先检查任务依赖是否形成循环。
 *
 * @param taskID - 当前任务 ID
 * @param taskByID - 任务索引
 * @param visited - 已完成访问的任务 ID
 * @param visiting - 当前递归路径中的任务 ID
 * @throws {Error} 任务依赖形成循环或依赖不存在时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function visitTask(
  taskID: string,
  taskByID: ReadonlyMap<string, RequirementTask>,
  visited: Set<string>,
  visiting: Set<string>,
): void {
  if (visited.has(taskID)) return
  if (visiting.has(taskID)) throw new Error("任务依赖形成循环")
  const task = taskByID.get(taskID)
  if (!task) throw new Error("任务依赖不存在")
  visiting.add(taskID)
  task.dependsOn.forEach((dependency) => visitTask(dependency, taskByID, visited, visiting))
  visiting.delete(taskID)
  visited.add(taskID)
}

/**
 * 去除模型返回的 Markdown JSON 包裹。
 *
 * @param text - 模型原始文本
 * @returns 去除代码块后的 JSON 文本
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function stripJsonFence(text: string): string {
  const lines = text.trim().split("\n")
  if (lines[0]?.trim().startsWith("```") && lines.at(-1)?.trim() === "```") return lines.slice(1, -1).join("\n").trim()
  return text.trim()
}

/**
 * 兼容模型在 JSON 前后输出简短解释或 reasoning 的情况。
 *
 * 需求编排模型仍被要求只返回 JSON；这里的容错只提取首个完整对象，避免
 * 合法分析结果因为供应商的包装文本被宿主静默隔离。
 */
function extractJsonCandidate(text: string): string {
  const fenced = stripJsonFence(text)
  try {
    JSON.parse(fenced) as unknown
    return fenced
  } catch {
    const start = fenced.indexOf("{")
    const end = fenced.lastIndexOf("}")
    if (start < 0 || end <= start) return fenced
    return fenced.slice(start, end + 1)
  }
}

/**
 * 要求未知值为对象记录。
 *
 * @param input - 未知值
 * @param name - 字段名称
 * @returns 对象记录
 * @throws {Error} 输入不是对象记录时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function requireRecord(input: unknown, name: string): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error(`${name}无效`)
  return input as Record<string, unknown>
}

/**
 * 要求未知值为受限文本。
 *
 * @param input - 未知值
 * @param name - 字段名称
 * @returns 清理后的文本
 * @throws {Error} 输入不是非空受限文本时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function requireText(input: unknown, name: string): string {
  if (typeof input !== "string" || input.trim().length === 0 || input.length > MAX_TEXT_LENGTH) throw new Error(`${name}无效`)
  return input.trim()
}

/**
 * 读取文本数组并限制每一项长度。
 *
 * @param input - 未知值
 * @param name - 字段名称
 * @returns 清理后的文本数组
 * @throws {Error} 输入不是文本数组时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function readTextList(input: unknown, name: string): readonly string[] {
  if (!Array.isArray(input)) throw new Error(`${name}无效`)
  return input.map((item) => requireText(item, name))
}

/**
 * 要求未知值为布尔值。
 *
 * @param input - 未知值
 * @param name - 字段名称
 * @returns 布尔值
 * @throws {Error} 输入不是布尔值时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function requireBoolean(input: unknown, name: string): boolean {
  if (typeof input !== "boolean") throw new Error(`${name}无效`)
  return input
}

/**
 * 要求未知值命中枚举集合。
 *
 * @param input - 未知值
 * @param values - 可接受的枚举集合
 * @param name - 字段名称
 * @returns 已校验的枚举值
 * @throws {Error} 输入不在枚举集合中时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function requireEnum<T extends string>(input: unknown, values: readonly T[], name: string): T {
  if (typeof input !== "string" || !values.includes(input as T)) throw new Error(`${name}无效`)
  return input as T
}

/**
 * 要求未知值为指定字面量。
 *
 * @param input - 未知值
 * @param value - 期望字面量
 * @param name - 字段名称
 * @returns 已校验的字面量
 * @throws {Error} 输入与期望字面量不一致时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function requireLiteral<T extends string>(input: unknown, value: T, name: string): T {
  if (input !== value) throw new Error(`${name}无效`)
  return value
}
