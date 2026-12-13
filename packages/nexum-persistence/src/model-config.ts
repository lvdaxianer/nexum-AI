/**
 * Nexum Core 的多模型配置存储实现。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */

import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { NEXUM_DEFAULT_MODEL_PROTOCOL, NexumModelConfigError } from "@nexum/core"
import type {
  NexumModelCapability,
  NexumModelConfig,
  NexumModelConfigInput,
  NexumModelConfigStore,
  NexumModelProtocolID,
} from "@nexum/core"

export interface FileModelConfigStoreOptions {
  readonly filePath: string
}

export type NexumStoredModelKind = "llm" | "multimodal"

export interface NexumStoredModelDefinition {
  readonly id: string
  readonly kind: NexumStoredModelKind
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly credential?: string
  readonly credentialRef?: string
}

export interface NexumModelDefinitionInput {
  readonly id: string
  readonly kind: NexumStoredModelKind
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol?: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly credential?: string
  readonly credentialRef?: string
}

export interface NexumModelDefinition {
  readonly id: string
  readonly kind: NexumStoredModelKind
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly credentialConfigured: boolean
  readonly credentialRef?: string
}

export interface NexumModelConfigState {
  readonly defaultModelID?: string
  readonly models: readonly NexumStoredModelDefinition[]
}

const DEFAULT_MODEL_ID = "default"

/**
 * 创建内存模型配置存储。
 *
 * @returns 支持旧单模型端口和多模型注册表的配置存储
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
export function createNexumModelConfigStore(): NexumModelConfigStore {
  let state = createEmptyState()
  return createStoreOperations(
    () => state,
    undefined,
    async (operation) => {
      const result = operation(state)
      state = result.state
      return result.result
    },
  )
}

/**
 * 创建文件模型配置存储。
 *
 * @param options 文件配置路径
 * @returns 支持 v1 读取和 v2 写入的配置存储
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
export function createFileModelConfigStore(options: FileModelConfigStoreOptions): NexumModelConfigStore {
  let state: NexumModelConfigState = createEmptyState()
  let loaded: Promise<void> | undefined
  let writeQueue = Promise.resolve()

  async function load(): Promise<void> {
    if (!loaded) loaded = readModelConfig(options.filePath).then((value) => { state = value })
    await loaded
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = writeQueue.then(operation)
    writeQueue = next.then(() => undefined, () => undefined)
    return next
  }

  return createStoreOperations(
    () => state,
    load,
    (operation) => enqueue(async () => {
      const result = operation(state)
      await persistModelConfig(options.filePath, result.state)
      state = result.state
      return result.result
    }),
  )
}

export function createEmptyState(): NexumModelConfigState {
  return { models: [] }
}

export function createNexumModelDefinition(input: NexumModelDefinitionInput): NexumStoredModelDefinition {
  const id = validateModelID(input.id)
  const kind = validateModelKind(input.kind)
  const capabilities = validateCapabilities(input.capabilities)
  const protocol = validateModelProtocol(input.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL)
  const baseUrl = validateBaseUrl(input.baseUrl)
  const model = validateModelName(input.model)
  const credential = validateCredential(input.credential, input.credentialRef)
  return {
    id,
    kind,
    capabilities,
    protocol,
    baseUrl,
    model,
    ...(credential.credential !== undefined ? { credential: credential.credential } : {}),
    ...(credential.credentialRef !== undefined ? { credentialRef: credential.credentialRef } : {}),
  }
}

export function updateNexumModelConfig(
  state: NexumModelConfigState,
  input: NexumModelConfigInput,
): { readonly state: NexumModelConfigState; readonly config: NexumModelConfig } {
  const current = getStoredDefault(state)
  const definition = createNexumModelDefinition({
    ...input,
    id: input.id ?? current?.id ?? DEFAULT_MODEL_ID,
    kind: input.kind ?? current?.kind ?? "llm",
    capabilities: input.capabilities ?? current?.capabilities ?? ["text", "streaming", "tool_calling"],
    protocol: input.protocol ?? current?.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL,
  })
  const next = upsertState(state, definition, true)
  return { state: next, config: toLegacyConfig(definition) }
}

export function upsertNexumModelDefinition(
  state: NexumModelConfigState,
  input: NexumModelDefinitionInput,
): { readonly state: NexumModelConfigState; readonly definition: NexumModelDefinition } {
  const definition = createNexumModelDefinition(input)
  return { state: upsertState(state, definition, false), definition: toSafeDefinition(definition) }
}

export function setNexumModelConfigDefault(
  state: NexumModelConfigState,
  id: string,
): { readonly state: NexumModelConfigState; readonly definition: NexumModelDefinition } {
  const modelID = validateModelID(id)
  const model = state.models.find((item) => item.id === modelID)
  if (!model) throw new NexumModelConfigError("model_not_found", "模型配置不存在")
  return { state: { ...state, defaultModelID: modelID }, definition: toSafeDefinition(model) }
}

export function toSafeDefinition(model: NexumStoredModelDefinition): NexumModelDefinition {
  return {
    id: model.id,
    kind: model.kind,
    capabilities: [...model.capabilities],
    protocol: model.protocol,
    baseUrl: model.baseUrl,
    model: model.model,
    credentialConfigured: model.credential !== undefined || model.credentialRef !== undefined,
    ...(model.credentialRef !== undefined ? { credentialRef: model.credentialRef } : {}),
  }
}

export function toLegacyConfig(model: NexumStoredModelDefinition): NexumModelConfig {
  return {
    protocol: model.protocol,
    baseUrl: model.baseUrl,
    model: model.model,
    credentialConfigured: model.credential !== undefined || model.credentialRef !== undefined,
    ...(model.credentialRef !== undefined ? { credentialRef: model.credentialRef } : {}),
  }
}

export function resolveNexumModelCredential(state: NexumModelConfigState, id?: string): string | undefined {
  const model = id === undefined ? getStoredDefault(state) : state.models.find((item) => item.id === id.trim())
  if (model?.credential !== undefined) return model.credential
  if (model?.credentialRef !== undefined) return process.env[model.credentialRef]
  return undefined
}

export function readNexumModelConfigState(value: unknown): NexumModelConfigState {
  if (isV2Envelope(value)) return parseV2Envelope(value)
  if (isV1Config(value)) return createV1State(value)
  if (isLegacySqliteConfig(value)) return createLegacySqliteState(value)
  throw new Error("模型配置文件格式无效")
}

export function serializeNexumModelConfigState(state: NexumModelConfigState): StoredModelConfigEnvelope {
  return {
    version: 2,
    ...(state.defaultModelID !== undefined ? { defaultModelID: state.defaultModelID } : {}),
    models: state.models.map((model) => ({
      id: model.id,
      kind: model.kind,
      capabilities: [...model.capabilities],
      protocol: model.protocol,
      baseUrl: model.baseUrl,
      model: model.model,
      ...(model.credential !== undefined ? { credential: model.credential } : {}),
      ...(model.credentialRef !== undefined ? { credentialRef: model.credentialRef } : {}),
    })),
  }
}

function createStoreOperations(
  getState: () => NexumModelConfigState,
  load: () => Promise<void> = async () => undefined,
  apply: <T>(operation: (state: NexumModelConfigState) => StateChange<T>) => Promise<T>,
): NexumModelConfigStore {
  return {
    async get() {
      await load()
      const model = getStoredDefault(getState())
      return model ? toLegacyConfig(model) : undefined
    },
    async getDefaultDefinition() {
      await load()
      const model = getStoredDefault(getState())
      return model ? toSafeDefinition(model) : undefined
    },
    async update(input) {
      await load()
      return apply((state) => {
        const result = updateNexumModelConfig(state, input)
        return { state: result.state, result: result.config }
      })
    },
    async list() {
      await load()
      return getState().models.map(toSafeDefinition)
    },
    async getById(id) {
      await load()
      const model = getState().models.find((item) => item.id === id.trim())
      return model ? toSafeDefinition(model) : undefined
    },
    async upsert(input) {
      await load()
      return apply((state) => {
        const result = upsertNexumModelDefinition(state, input)
        return { state: result.state, result: result.definition }
      })
    },
    async setDefault(id) {
      await load()
      return apply((state) => {
        const result = setNexumModelConfigDefault(state, id)
        return { state: result.state, result: result.definition }
      })
    },
    async resolveCredential(id) {
      await load()
      return resolveNexumModelCredential(getState(), id)
    },
  }
}

interface StateChange<T> {
  readonly state: NexumModelConfigState
  readonly result: T
}

function getStoredDefault(state: NexumModelConfigState): NexumStoredModelDefinition | undefined {
  if (state.defaultModelID !== undefined) return state.models.find((model) => model.id === state.defaultModelID)
  return state.models[0]
}

function upsertState(
  state: NexumModelConfigState,
  definition: NexumStoredModelDefinition,
  makeDefault: boolean,
): NexumModelConfigState {
  const models = state.models.some((model) => model.id === definition.id)
    ? state.models.map((model) => model.id === definition.id ? definition : model)
    : [...state.models, definition]
  return {
    models,
    defaultModelID: makeDefault || state.defaultModelID === undefined ? definition.id : state.defaultModelID,
  }
}

function validateModelID(value: string): string {
  const id = value.trim()
  if (!id) throw new NexumModelConfigError("invalid_id", "模型 ID 不能为空")
  return id
}

function validateModelKind(value: NexumStoredModelKind): NexumStoredModelKind {
  if (value !== "llm" && value !== "multimodal") throw new NexumModelConfigError("invalid_kind", "模型类型必须是 llm 或 multimodal")
  return value
}

function validateModelProtocol(value: NexumModelProtocolID): NexumModelProtocolID {
  const protocol = value.trim()
  if (!protocol) throw new NexumModelConfigError("invalid_protocol", "模型协议不能为空")
  return protocol
}

function validateCapabilities(value: readonly NexumModelCapability[]): readonly NexumModelCapability[] {
  const capabilities = [...new Set(value)]
  if (capabilities.length === 0) throw new NexumModelConfigError("invalid_capabilities", "模型至少需要一个能力")
  return capabilities
}

function validateBaseUrl(value: string): string {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error()
    if (url.username || url.password || url.search || url.hash) throw new Error()
    return url.toString().replace(/\/$/, "")
  } catch {
    throw new NexumModelConfigError("invalid_url", "Base URL 必须是合法的 HTTP 或 HTTPS 地址")
  }
}

function validateModelName(value: string): string {
  const model = value.trim()
  if (!model) throw new NexumModelConfigError("invalid_model", "模型名称不能为空")
  return model
}

function validateCredential(
  credential: string | undefined,
  credentialRef: string | undefined,
): { readonly credential?: string; readonly credentialRef?: string } {
  if (credential !== undefined && credentialRef !== undefined) {
    throw new NexumModelConfigError("invalid_credential", "credential 与 credentialRef 只能配置一个")
  }
  if (credential !== undefined && !credential.trim()) {
    throw new NexumModelConfigError("invalid_credential", "credential 不能为空")
  }
  if (credentialRef !== undefined && !credentialRef.trim()) {
    throw new NexumModelConfigError("invalid_credential", "credentialRef 不能为空")
  }
  return {
    ...(credential !== undefined ? { credential } : {}),
    ...(credentialRef !== undefined ? { credentialRef: credentialRef.trim() } : {}),
  }
}

async function readModelConfig(filePath: string): Promise<NexumModelConfigState> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isMissingFile(error)) return undefined
    throw error
  })
  if (text === undefined) return createEmptyState()
  return readNexumModelConfigState(JSON.parse(text) as unknown)
}

async function persistModelConfig(filePath: string, state: NexumModelConfigState): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  let moved = false
  try {
    await writeFile(temporaryPath, `${JSON.stringify(serializeNexumModelConfigState(state), null, 2)}\n`, { encoding: "utf8", mode: 0o600 })
    await rename(temporaryPath, filePath)
    moved = true
  } finally {
    if (!moved) await rm(temporaryPath, { force: true }).catch(() => undefined)
  }
}

function parseV2Envelope(value: StoredModelConfigEnvelope): NexumModelConfigState {
  const models = value.models.map((model) => createNexumModelDefinition(model))
  if (new Set(models.map((model) => model.id)).size !== models.length) throw new Error("模型配置包含重复模型 ID")
  validateDefaultModelID(value.defaultModelID, models)
  return { models, ...(value.defaultModelID !== undefined ? { defaultModelID: value.defaultModelID } : {}) }
}

function createV1State(value: StoredV1ModelConfig): NexumModelConfigState {
  const model = createNexumModelDefinition({
    ...value,
    id: DEFAULT_MODEL_ID,
    kind: "llm",
    capabilities: ["text", "streaming", "tool_calling"],
    protocol: value.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL,
  })
  return { defaultModelID: model.id, models: [model] }
}

function createLegacySqliteState(value: LegacySqliteModelConfig): NexumModelConfigState {
  const model = createNexumModelDefinition({
    ...value.safe,
    id: DEFAULT_MODEL_ID,
    kind: "llm",
    capabilities: ["text", "streaming", "tool_calling"],
    protocol: value.safe.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL,
    credential: value.credential,
    credentialRef: value.credentialRef,
  })
  return { defaultModelID: model.id, models: [model] }
}

function validateDefaultModelID(id: string | undefined, models: readonly NexumStoredModelDefinition[]): void {
  if (id !== undefined && !models.some((model) => model.id === id)) throw new Error("模型配置默认模型不存在")
}

function isV2Envelope(value: unknown): value is StoredModelConfigEnvelope {
  return isRecord(value) && value.version === 2 && Array.isArray(value.models) && value.models.every(isStoredModelDefinition)
}

function isV1Config(value: unknown): value is StoredV1ModelConfig {
  return isRecord(value) && value.version === 1 && typeof value.baseUrl === "string" && typeof value.model === "string" && isCredentialFields(value)
}

function isLegacySqliteConfig(value: unknown): value is LegacySqliteModelConfig {
  return isRecord(value) && isRecord(value.safe) && typeof value.safe.baseUrl === "string" && typeof value.safe.model === "string" && isCredentialFields(value)
}

function isStoredModelDefinition(value: unknown): value is NexumModelDefinitionInput {
  return isRecord(value)
    && typeof value.id === "string"
    && (value.kind === "llm" || value.kind === "multimodal")
    && Array.isArray(value.capabilities)
    && value.capabilities.every(isModelCapability)
    && (value.protocol === undefined || typeof value.protocol === "string")
    && typeof value.baseUrl === "string"
    && typeof value.model === "string"
    && isCredentialFields(value)
}

function isModelCapability(value: unknown): value is NexumModelCapability {
  return value === "text" || value === "reasoning" || value === "tool_calling" || value === "vision" || value === "streaming"
}

function isCredentialFields(value: Record<string, unknown>): boolean {
  return (value.credential === undefined || typeof value.credential === "string") && (value.credentialRef === undefined || typeof value.credentialRef === "string")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isMissingFile(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT"
}

interface StoredModelConfigEnvelope {
  readonly version: 2
  readonly defaultModelID?: string
  readonly models: readonly NexumModelDefinitionInput[]
}

interface StoredV1ModelConfig {
  readonly version: 1
  readonly baseUrl: string
  readonly model: string
  readonly protocol?: NexumModelProtocolID
  readonly credential?: string
  readonly credentialRef?: string
}

interface LegacySqliteModelConfig {
  readonly safe: {
    readonly baseUrl: string
    readonly model: string
    readonly protocol?: NexumModelProtocolID
  }
  readonly credential?: string
  readonly credentialRef?: string
}
