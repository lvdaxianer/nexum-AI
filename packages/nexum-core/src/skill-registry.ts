/** Nexum Core 的 Skill Registry 端口。 */

export type NexumSkillStatus = "ready" | "invalid" | "conflict"

export type NexumSkillSourceType = "local-directory"

export type NexumSkillSourceKind = "builtin" | "registered"

/** Skill 元数据所在的物理命名空间。 */
export type NexumSkillNamespace = "global" | "session"

/** Skill 元数据的所有者；Session Skill 必须绑定到一个明确的 Session。 */
export type NexumSkillOwner =
  | { readonly namespace: "global" }
  | { readonly namespace: "session"; readonly sessionID: string }

/** 注册或更新 Skill 时使用的稳定来源参数。 */
export interface NexumSkillSourceInput {
  readonly name: string
  readonly path: string
}

/** Runtime 随包提供、启动时安装到 Global builtin namespace 的 Skill。 */
export interface NexumBuiltinSkillInput {
  readonly name: string
  readonly path: string
}

/** 创建 Session Skill 时使用的来源参数；省略 path 表示复制已有全局 Skill。 */
export interface NexumSessionSkillSourceInput {
  readonly name: string
  readonly path?: string
}

/** Skill frontmatter 中声明的一组 Provider Tool。 */
export interface NexumSkillToolDeclaration {
  readonly providerID: string
  readonly names: readonly string[]
}

export interface NexumSkillSummary {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly version?: string
  readonly digest: string
  readonly fileCount: number
  readonly files: readonly string[]
  readonly status: NexumSkillStatus
  readonly diagnostics: readonly string[]
  readonly toolDeclarations?: readonly NexumSkillToolDeclaration[]
  readonly sourceType?: NexumSkillSourceType
  readonly sourceKind?: NexumSkillSourceKind
  readonly namespace?: NexumSkillNamespace
  readonly sessionID?: string
  readonly registeredAt?: string
  readonly updatedAt?: string
}

/** 供 Metadata Index 持久化的完整 Skill 元数据；path 只在内部使用。 */
export interface NexumSkillMetadata extends NexumSkillSummary {
  readonly path: string
  readonly namespace: NexumSkillNamespace
  readonly sourceKind: NexumSkillSourceKind
  readonly registeredAt: string
  readonly updatedAt: string
  readonly sessionID?: string
}

/** Metadata Index 的查询条件。 */
export interface NexumSkillMetadataQuery {
  readonly namespace?: NexumSkillNamespace
  readonly sessionID?: string
}

/** Skill 元数据的幂等持久化端口。 */
export interface NexumSkillMetadataStore {
  readonly list: (query?: NexumSkillMetadataQuery) => Promise<readonly NexumSkillMetadata[]>
  readonly get: (owner: NexumSkillOwner, skillID: string) => Promise<NexumSkillMetadata | undefined>
  readonly upsert: (metadata: NexumSkillMetadata) => Promise<void>
  readonly remove: (owner: NexumSkillOwner, skillID: string) => Promise<void>
  readonly deleteSession: (sessionID: string) => Promise<void>
}

/** 由本地来源提供的受管 Skill 目录操作。 */
export interface NexumManagedSkillSource {
  readonly managedRoot?: string
  readonly copyToManaged: (owner: NexumSkillOwner, address: string, skillID?: string) => Promise<string>
  readonly installBuiltin: (address: string, skillID: string) => Promise<string>
  readonly discoverOwned: (owner: NexumSkillOwner) => Promise<readonly NexumSkillCandidate[]>
  readonly removeOwned: (owner: NexumSkillOwner, skillID: string) => Promise<void>
}

export interface NexumSkillPackage extends NexumSkillSummary {
  readonly read: (relativePath: string) => Promise<string>
}

/** Skill 来源扫描后交给应用层编排的候选。 */
export interface NexumSkillCandidate extends NexumSkillSummary {
  readonly address: string
  readonly read: (relativePath: string) => Promise<string>
}

/** Skill 注册记录的持久化形态。 */
export interface NexumSkillRegistration {
  readonly address: string
  readonly sourceType: NexumSkillSourceType
  readonly sourceKind?: NexumSkillSourceKind
  readonly skillID?: string
  readonly registeredAt: string
  readonly updatedAt: string
  readonly digest?: string
  readonly status?: NexumSkillStatus
  readonly diagnostics?: readonly string[]
}

/** Skill 注册状态存储端口。 */
export interface NexumSkillRegistrationStore {
  readonly list: () => Promise<readonly NexumSkillRegistration[]>
  readonly save: (registration: NexumSkillRegistration) => Promise<void>
  readonly remove: (address: string) => Promise<void>
}

/** Session Tool 当前绑定的生命周期状态。 */
export type NexumSessionToolBindingStatus = "active" | "unavailable"

/** 可持久化的 Session Tool binding 元数据；不包含执行函数、连接或凭据。 */
export interface NexumSessionToolBinding {
  readonly sessionID: string
  readonly skillID: string
  readonly providerID: string
  readonly names: readonly string[]
  readonly skillDigest: string
  readonly revision: number
  readonly status: NexumSessionToolBindingStatus
  readonly updatedAt: string
}

/** Session Tool binding 的可替换持久化端口。 */
export interface NexumSessionToolBindingStore {
  readonly list: (sessionID: string) => Promise<readonly NexumSessionToolBinding[]>
  readonly replace: (sessionID: string, bindings: readonly NexumSessionToolBinding[]) => Promise<void>
  readonly delete: (sessionID: string) => Promise<void>
}

/** Session Skill binding 的生命周期状态。 */
export const NEXUM_SESSION_SKILL_BINDING_STATUSES = ["enabled", "unavailable"] as const

export type NexumSessionSkillBindingStatus = (typeof NEXUM_SESSION_SKILL_BINDING_STATUSES)[number]

/** 可持久化的 Session Skill binding 元数据；不包含 Skill 源文本或执行对象。 */
export interface NexumSessionSkillBinding {
  readonly sessionID: string
  readonly skillID: string
  readonly skillDigest: string
  readonly status: NexumSessionSkillBindingStatus
  readonly updatedAt: string
}

/** Session Skill binding 的可替换持久化端口。 */
export interface NexumSessionSkillBindingStore {
  readonly list: (sessionID: string) => Promise<readonly NexumSessionSkillBinding[]>
  readonly replace: (sessionID: string, bindings: readonly NexumSessionSkillBinding[]) => Promise<void>
  readonly delete: (sessionID: string) => Promise<void>
}

/** 外部 Skill 来源端口；不负责注册生命周期和冲突决策。 */
export interface NexumSkillSource {
  readonly discover: () => Promise<readonly NexumSkillCandidate[]>
  readonly scan: (registration: NexumSkillRegistration) => Promise<NexumSkillCandidate>
  readonly normalizeAddress: (address: string) => string
  readonly isConfiguredAddress?: (address: string) => boolean
  readonly remove?: (address: string) => Promise<void>
  readonly managed?: NexumManagedSkillSource
}

export type NexumSkillRegistryErrorCode = "builtin" | "source_not_removable" | "source_remove_failed" | "persistence_failed" | "managed_root_not_configured" | "managed_root_invalid" | "batch_invalid" | "batch_conflict"

/**
 * Skill Registry 生命周期错误，供控制面映射稳定公共错误。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-28
 */
export class NexumSkillRegistryError extends Error {
  constructor(
    readonly code: NexumSkillRegistryErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumSkillRegistryError"
  }
}

export interface NexumSkillRegistry {
  readonly register: (input: NexumSkillSourceInput | string) => Promise<NexumSkillSummary>
  readonly registerMany?: (inputs: readonly NexumSkillSourceInput[]) => Promise<readonly NexumSkillSummary[]>
  readonly refresh: (id?: string) => Promise<void>
  readonly list: () => Promise<readonly NexumSkillSummary[]>
  readonly get: (id: string) => Promise<NexumSkillPackage | undefined>
  readonly unregister: (id: string) => Promise<void>
  readonly remove: (id: string) => Promise<void>
  readonly listFor?: (owner: NexumSkillOwner) => Promise<readonly NexumSkillSummary[]>
  readonly getFor?: (owner: NexumSkillOwner, id: string) => Promise<NexumSkillPackage | undefined>
  readonly refreshFor?: (owner: NexumSkillOwner, id?: string) => Promise<void>
  readonly registerFor?: (owner: NexumSkillOwner, input: NexumSessionSkillSourceInput | string, skillID?: string) => Promise<NexumSkillSummary>
  readonly update?: (input: NexumSkillSourceInput | string, path?: string) => Promise<NexumSkillSummary>
  readonly updateFor?: (owner: NexumSkillOwner, id: string, input: NexumSkillSourceInput | string, path?: string) => Promise<NexumSkillSummary>
  readonly unregisterFor?: (owner: NexumSkillOwner, id: string) => Promise<void>
  readonly removeFor?: (owner: NexumSkillOwner, id: string) => Promise<void>
  readonly copyFor?: (owner: NexumSkillOwner, id: string) => Promise<NexumSkillSummary>
  readonly copySession?: (sourceSessionID: string, targetSessionID: string) => Promise<void>
}
