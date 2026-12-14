import type { PermissionPort, ToolRequest } from "./index.js"
import type { NexumSessionSkillBinding, NexumSkillNamespace, NexumSkillOwner, NexumSkillPackage, NexumSkillRegistry, NexumSkillSummary, NexumSkillToolDeclaration } from "./skill-registry.js"

/** Skill mention 在原始用户输入中的位置。 */
export interface NexumSkillMention {
  /** 原始输入中的起始 UTF-16 下标。 */
  readonly start: number
  /** 原始输入中的结束 UTF-16 下标。 */
  readonly end: number
  /** 包含 @ 前缀的原始 mention 文本。 */
  readonly text: string
}

/** 用户从 Skill 选择器中明确选中的引用。 */
export interface NexumSkillReference {
  /** Registry 中稳定的 Skill ID。 */
  readonly id: string
  /** UI 展示的 Skill 名称。 */
  readonly name: string
  /** Skill 所属的 Registry 命名空间；缺省时使用旧版兼容解析。 */
  readonly namespace?: NexumSkillNamespace
  /** 引用在原始用户输入中的范围。 */
  readonly mention: NexumSkillMention
}
/** 一次 Skill 激活后附着到 Prompt 的内容。 */
export interface NexumSkillAttachment {
  /** Registry 中稳定的 Skill ID。 */
  readonly id: string
  /** 对 UI 和模型展示的 Skill 名称。 */
  readonly name: string
  /** 经过授权后读取的 Skill 指令文本。 */
  readonly text: string
  /** Skill 当前 digest，用于 Session Tool reconcile。 */
  readonly digest: string
  /** Skill frontmatter 中声明的 Session Tool。 */
  readonly toolDeclarations: readonly NexumSkillToolDeclaration[]
  /** 附件来源；保留 Session 来源类型以兼容既有调用方。 */
  readonly source: NexumSkillActivationSource
  /** 显式引用的首次 mention。 */
  readonly mention?: NexumSkillMention
}

/** Skill 附件进入当前 Prompt 的来源。 */
export type NexumSkillActivationSource = "explicit" | "session"

/** Skill 激活产生的系统消息。 */
export interface NexumSkillSystemMessage {
  /** 固定为 system，避免 Skill 指令被误当作用户内容。 */
  readonly role: "system"
  /** 包裹后的 Skill 指令内容。 */
  readonly content: string
  /** 用于上下文来源识别和去重的稳定标识。 */
  readonly sourceID: string
}

/** Skill 解析后供 Coding Loop 使用的 Prompt 增量。 */
export interface NexumSkillPrompt {
  /** 本次 Prompt 实际激活的 Skill 附件。 */
  readonly skills: readonly NexumSkillAttachment[]
  readonly systemMessages: readonly NexumSkillSystemMessage[]
  /** 本次显式激活的 Skill Tool 声明，供 Session Runtime 建立 binding。 */
  readonly toolDeclarations?: readonly NexumSkillActivationTools[]
}

/** 单个 Skill 激活产生的可持久化 Tool 声明输入。 */
export interface NexumSkillActivationTools {
  readonly skillID: string
  readonly skillDigest: string
  readonly declarations: readonly NexumSkillToolDeclaration[]
}

/** Skill 激活请求。 */
export interface NexumSkillInvocationInput {
  readonly sessionID: string
  readonly text: string
  readonly skills?: readonly NexumSkillReference[]
  /** 当前 Session 已启用的 Skill binding；由应用层从持久化端口恢复。 */
  readonly sessionSkills?: readonly NexumSessionSkillBinding[]
}

/** 可替换的 Skill 激活端口。 */
export interface NexumSkillInvocationPort {
  readonly resolve: (input: NexumSkillInvocationInput) => Promise<NexumSkillPrompt>
}

/** Skill 激活失败的稳定错误码。 */
export type NexumSkillInvocationErrorCode = "skill_not_found" | "skill_not_ready" | "skill_permission_denied"

/** Skill 激活失败错误，供 API/UI 映射稳定错误码。 */
export class NexumSkillInvocationError extends Error {
  constructor(
    readonly code: NexumSkillInvocationErrorCode,
    message: string,
    readonly skillID: string,
  ) {
    super(message)
    this.name = "NexumSkillInvocationError"
  }
}

/** Skill 激活端口依赖。 */
export interface NexumSkillInvocationOptions {
  readonly registry: NexumSkillRegistry
  readonly permission: PermissionPort
}

/** 单个 Skill 激活的内部参数。 */
interface SkillActivationInput {
  readonly sessionID: string
  readonly skillID: string
  readonly namespace?: NexumSkillNamespace
  readonly mention?: NexumSkillMention
  readonly source: NexumSkillActivationSource
  readonly summaries: readonly NexumSkillSummary[]
  readonly options: NexumSkillInvocationOptions
}

/** Skill 主说明文件的固定相对路径。 */
const SKILL_INSTRUCTION_FILE = "SKILL.md"

/** Skill 激活必须经过的统一权限动作。 */
const SKILL_PERMISSION_ACTION = "skill.use"

/**
 * 创建独立的 Skill 激活端口。
 *
 * 该端口解析显式 @skill，并构建当前 Session 可见的 Skill 描述目录。
 * @param options - Registry 与权限端口
 * @returns 可被 Coding Loop 复用的 Skill Prompt 解析器
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
export function createNexumSkillInvocationPort(options: NexumSkillInvocationOptions): NexumSkillInvocationPort {
  return {
    resolve: (input) => resolveSkillPrompt(input, options),
  }
}

/**
 * 解析一条用户输入并构建 Skill 描述目录，按需加载显式 Skill。
 *
 * 同一个 Skill 的重复 mention 只激活一次，并保留首次出现的位置。
 * @param input - Session 与用户原始输入
 * @param options - Skill Registry 与权限端口
 * @returns Skill 附件和系统消息
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function resolveSkillPrompt(
  input: NexumSkillInvocationInput,
  options: NexumSkillInvocationOptions,
): Promise<NexumSkillPrompt> {
  // 只消费调用方提交的结构化引用，普通文本中的 @skill 不参与激活。
  const explicit = deduplicateReferences(input.skills ?? [])
  const summaries = await visibleSkillSummaries(options.registry, input.sessionID)
  const attachments: NexumSkillAttachment[] = []
  // 显式引用优先，保证用户本轮提供的 mention 元数据不会被 Session binding 覆盖。
  for (const reference of explicit) {
    const attachment = await activateSkill({
      sessionID: input.sessionID,
      skillID: reference.id,
      namespace: reference.namespace,
      mention: reference.mention,
      source: "explicit",
      summaries,
      options,
    })
    attachments.push(attachment)
  }
  const catalogMessage = toSkillCatalogMessage(visibleSkillCatalog(summaries, input.sessionID, input.sessionSkills ?? []))
  const systemMessages = catalogMessage
    ? [catalogMessage, ...attachments.map(toSystemMessage)]
    : attachments.map(toSystemMessage)
  return {
    skills: attachments,
    systemMessages,
    toolDeclarations: attachments.map((attachment) => ({
      skillID: attachment.id,
      skillDigest: attachment.digest,
      declarations: attachment.toolDeclarations,
    })),
  }
}

/**
 * 按 Skill ID 去重而不改变首次出现顺序。
 * @param references - 调用方明确选中的 Skill 引用
 * @returns 每个 Skill 的首次引用
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function deduplicateReferences(references: readonly NexumSkillReference[]): NexumSkillReference[] {
  const seen = new Set<string>()
  return references.filter((reference) => {
    const id = reference.id
    // 重复 mention 只保留第一次，避免重复审批和重复注入上下文。
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/**
 * 对单个 mention 执行 Registry 查询、权限审批和内容读取。
 * @param input - 单个 Skill 激活的上下文参数
 * @returns 已加载的 Skill 附件
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function activateSkill(input: SkillActivationInput): Promise<NexumSkillAttachment> {
  const id = input.skillID
  const summary = findSkillSummary(input.summaries, id, input.namespace)
  assertSkillReady(summary, id)
  await requestSkillPermission(input.options.permission, input.sessionID, id)
  const skill = await getVisibleSkill(input.options.registry, input.sessionID, summary)
  assertSkillReadable(skill, id)
  // 只读取主说明文件，附加 references/scripts 仍由 Skill 自己声明和引导。
  return {
    id: skill.id,
    name: skill.name,
    text: await readSkillInstruction(skill, id),
    digest: skill.digest,
    toolDeclarations: skill.toolDeclarations ?? [],
    source: input.source,
    mention: input.mention,
  }
}

/**
 * 读取 Skill 主说明，并将文件竞态转换为稳定的不可用错误。
 *
 * @param skill - 已通过 Registry 和权限校验的 Skill 包
 * @param skillID - Skill 稳定标识
 * @returns 主说明文本
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
async function readSkillInstruction(skill: NexumSkillPackage, skillID: string): Promise<string> {
  try {
    return await skill.read(SKILL_INSTRUCTION_FILE)
  } catch {
    throw new NexumSkillInvocationError("skill_not_ready", `Skill 不可读取: ${skillID}`, skillID)
  }
}

async function visibleSkillSummaries(registry: NexumSkillRegistry, sessionID: string): Promise<readonly NexumSkillSummary[]> {
  const global = await registry.list()
  const session = await registry.listFor?.({ namespace: "session", sessionID }) ?? []
  return [...global, ...session]
}

/**
 * 按当前 Session 的可见性和启用状态组装 Skill 描述目录。
 *
 * @param summaries - Global 与当前 Session 的 Registry 摘要
 * @param sessionID - 当前 Session 标识
 * @param bindings - 当前调用方恢复的 Session Skill binding
 * @returns 去重后的可见 Skill 摘要，Session Skill 覆盖同 ID 的 Global Skill
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function visibleSkillCatalog(
  summaries: readonly NexumSkillSummary[],
  sessionID: string,
  bindings: readonly NexumSessionSkillBinding[],
): readonly NexumSkillSummary[] {
  const enabledSessionSkillIDs = new Set(bindings
    .filter((binding) => binding.sessionID === sessionID && binding.status === "enabled")
    .map((binding) => binding.skillID))
  const catalog = new Map<string, NexumSkillSummary>()
  summaries
    .filter((summary) => summary.status === "ready" && (summary.namespace ?? "global") === "global")
    .forEach((summary) => catalog.set(summary.id, summary))
  summaries
    .filter((summary) => summary.status === "ready" && summary.namespace === "session" && summary.sessionID === sessionID && enabledSessionSkillIDs.has(summary.id))
    .forEach((summary) => catalog.set(summary.id, summary))
  return [...catalog.values()]
}

/**
 * 将 Skill 描述目录编码为一次请求内的临时系统消息。
 *
 * @param summaries - 已按作用域和状态筛选的 Skill 摘要
 * @returns 非空目录对应的系统消息；目录为空时不创建消息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function toSkillCatalogMessage(summaries: readonly NexumSkillSummary[]): NexumSkillSystemMessage | undefined {
  if (summaries.length === 0) return undefined
  const entries = summaries.map((summary) => ({
    id: summary.id,
    name: summary.name,
    description: summary.description,
    namespace: summary.namespace ?? "global",
  }))
  return {
    role: "system",
    content: `<skill_catalog>\n${JSON.stringify(entries)}\n</skill_catalog>`,
    sourceID: "skill:catalog",
  }
}

async function getVisibleSkill(registry: NexumSkillRegistry, sessionID: string, summary: NexumSkillSummary): Promise<Awaited<ReturnType<NexumSkillRegistry["get"]>>> {
  const owner: NexumSkillOwner = summary.namespace === "session" ? { namespace: "session", sessionID } : { namespace: "global" }
  return owner.namespace === "session" && registry.getFor ? registry.getFor(owner, summary.id) : registry.get(summary.id)
}

/**
 * 按 ID 查找 Skill 摘要。
 * @param summaries - Registry 快照
 * @param skillID - 目标 Skill ID
 * @returns 匹配的摘要或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function findSkillSummary(summaries: readonly NexumSkillSummary[], skillID: string, namespace?: NexumSkillNamespace): NexumSkillSummary | undefined {
  if (namespace === "session") return summaries.find((item) => item.id === skillID && item.namespace === namespace) ?? summaries.find((item) => item.id === skillID && item.namespace === undefined)
  if (namespace === "global") return summaries.find((item) => item.id === skillID && (item.namespace ?? "global") === namespace)
  return summaries.find((item) => item.id === skillID && item.namespace === "session") ?? summaries.find((item) => item.id === skillID)
}

/**
 * 校验 Skill 已注册且处于可激活状态。
 * @param summary - Registry 摘要
 * @param skillID - 目标 Skill ID
 * @returns 无返回值，失败时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function assertSkillReady(summary: NexumSkillSummary | undefined, skillID: string): asserts summary is NexumSkillSummary {
  // 未注册的 ID 直接返回稳定错误，不触发任何工具或权限动作。
  if (!summary) throw new NexumSkillInvocationError("skill_not_found", `Skill 不存在: ${skillID}`, skillID)
  // invalid/conflict Skill 不允许绕过 Registry 状态直接读取。
  if (summary.status !== "ready") {
    throw new NexumSkillInvocationError("skill_not_ready", `Skill 不可激活: ${skillID}`, skillID)
  }
}

/**
 * 通过统一 PermissionPort 审批 Skill 激活。
 * @param permission - 权限端口
 * @param sessionID - 当前 Session
 * @param skillID - 目标 Skill ID
 * @returns 权限允许后的完成 Promise
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function requestSkillPermission(permission: PermissionPort, sessionID: string, skillID: string): Promise<void> {
  const request = createSkillPermissionRequest(sessionID, skillID)
  // 权限端口可以阻塞等待 UI 决策，取消由共享 PermissionPort 负责唤醒。
  const effect = await permission.evaluate(request)
  // ask/deny 都不能当作授权，取消时 Broker 会将 pending request 解析为 deny。
  if (effect !== "allow") {
    throw new NexumSkillInvocationError("skill_permission_denied", `Skill 权限被拒绝: ${skillID}`, skillID)
  }
}

/**
 * 校验审批后仍可读取的 Skill 包。
 * @param skill - Registry 返回的 Skill 包
 * @param skillID - 目标 Skill ID
 * @returns 非空 Skill 包
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function assertSkillReadable<T>(skill: T | undefined, skillID: string): asserts skill is T {
  // Registry 在审批期间可能刷新，读取不到时按不可用处理。
  if (!skill) throw new NexumSkillInvocationError("skill_not_ready", `Skill 不可读取: ${skillID}`, skillID)
}

/**
 * 构造统一的 skill.use 权限请求。
 * @param sessionID - 当前 Session
 * @param skillID - 已校验的 Skill ID
 * @returns 权限端口可消费的请求
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function createSkillPermissionRequest(sessionID: string, skillID: string): ToolRequest {
  // skill.use 使用与普通工具相同的 ToolRequest 形状，保持权限边界统一。
  return {
    sessionID,
    toolName: "skill",
    action: SKILL_PERMISSION_ACTION,
    resource: skillID,
    input: { skillID },
  }
}

/**
 * 把 Skill 附件转换为模型可见的系统消息。
 * @param attachment - 已授权并读取的 Skill
 * @returns 带稳定 sourceID 的系统消息
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function toSystemMessage(attachment: NexumSkillAttachment): NexumSkillSystemMessage {
  // sourceID 用于上下文压缩与项目上下文恢复时的来源去重。
  return {
    role: "system",
    content: `<skill_content id="${attachment.id}">\n${attachment.text}\n</skill_content>`,
    sourceID: `skill:${attachment.id}`,
  }
}
