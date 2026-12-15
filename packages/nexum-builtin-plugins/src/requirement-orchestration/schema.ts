import type { RequirementOrchestrationResult, RequirementTask, RequirementTaskPriority } from "./types.ts"

const MAX_TASK_COUNT = 24
const MAX_TEXT_LENGTH = 4_000
const COMPLEXITIES: readonly RequirementOrchestrationResult["complexity"][] = ["low", "medium", "high"]
const PRIORITIES: readonly RequirementTaskPriority[] = ["low", "medium", "high", "critical"]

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
  return {
    version: requireLiteral(record.version, "1", "version"),
    shouldDecompose: requireBoolean(record.shouldDecompose, "shouldDecompose"),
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
  const candidate = stripJsonFence(text)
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
