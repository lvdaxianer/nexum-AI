/** Application 层的双模型池目录与启动校验。 */

import { NexumModelResolutionError } from "@nexum/core"
import type { ModelPort, NexumModelDefinition, NexumModelRuntimePort, NexumModelSnapshot } from "@nexum/core"

export type NexumApplicationModelRole = "llm" | "multimodal"

export interface NexumApplicationModel {
  readonly modelID: string
  readonly definition: NexumModelDefinition
  readonly createModelPort: () => ModelPort
}

export interface NexumApplicationModelCatalogInput {
  readonly llm: readonly NexumApplicationModel[]
  readonly multimodal?: readonly NexumApplicationModel[]
  readonly defaults: {
    readonly llm: string
    readonly multimodal?: string
  }
}

export interface NexumApplicationModelCatalog {
  readonly llm: readonly NexumApplicationModel[]
  readonly multimodal: readonly NexumApplicationModel[]
  readonly defaults: {
    readonly llm: string
    readonly multimodal?: string
  }
}

export type NexumApplicationModelPoolErrorCode =
  | "llm_pool_empty"
  | "duplicate_model_id"
  | "invalid_role_capability"
  | "default_model_not_found"
  | "model_id_mismatch"

export class NexumApplicationModelPoolError extends Error {
  constructor(
    readonly code: NexumApplicationModelPoolErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumApplicationModelPoolError"
  }
}

export function createNexumApplicationModelCatalog(input: NexumApplicationModelCatalogInput): NexumApplicationModelCatalog {
  if (input.llm.length === 0) throw new NexumApplicationModelPoolError("llm_pool_empty", "LLM 模型池不能为空")

  validatePool("llm", input.llm)
  const multimodal = input.multimodal ?? []
  validatePool("multimodal", multimodal)
  validateDefault("llm", input.llm, input.defaults.llm)
  if (input.defaults.multimodal !== undefined) validateDefault("multimodal", multimodal, input.defaults.multimodal)
  return {
    llm: input.llm,
    multimodal,
    defaults: input.defaults,
  }
}

export function createNexumApplicationModelRuntime(catalog: NexumApplicationModelCatalog): NexumModelRuntimePort {
  return {
    async resolve(input) {
      const model = catalog[input.role].find((candidate) => candidate.modelID === input.snapshot.modelID)
      if (!model || !matchesSnapshot(model.definition, input.snapshot)) {
        throw new NexumModelResolutionError("model_unavailable", `Session 选中的 ${input.role} 模型当前不可用：${input.snapshot.modelID}`)
      }
      return model.createModelPort()
    },
  }
}

export function createNexumApplicationModelSnapshot(model: NexumApplicationModel): NexumModelSnapshot {
  return {
    modelID: model.definition.id,
    adapterID: model.definition.adapterID,
    presetID: model.definition.presetID,
    protocol: model.definition.protocol,
    kind: model.definition.kind,
    modelType: model.definition.modelType,
    inputModalities: [...model.definition.inputModalities],
    outputModalities: [...model.definition.outputModalities],
    capabilities: [...model.definition.capabilities],
    ...(model.definition.contextWindow !== undefined ? { contextWindow: model.definition.contextWindow } : {}),
    ...(model.definition.maxOutputTokens !== undefined ? { maxOutputTokens: model.definition.maxOutputTokens } : {}),
    configDigest: createNexumApplicationModelDigest(model.definition),
  }
}

export function createNexumApplicationModelDigest(definition: NexumModelDefinition): string {
  return `sha256:${new Bun.CryptoHasher("sha256").update(JSON.stringify({
    id: definition.id,
    adapterID: definition.adapterID,
    presetID: definition.presetID,
    protocol: definition.protocol,
    kind: definition.kind,
    modelType: definition.modelType,
    inputModalities: [...definition.inputModalities].sort(),
    outputModalities: [...definition.outputModalities].sort(),
    capabilities: [...definition.capabilities].sort(),
    baseUrl: definition.baseUrl,
    model: definition.model,
    contextWindow: definition.contextWindow,
    maxOutputTokens: definition.maxOutputTokens,
  })).digest("hex")}`
}

function validatePool(role: NexumApplicationModelRole, models: readonly NexumApplicationModel[]): void {
  const ids = new Set<string>()
  for (const model of models) {
    if (model.modelID !== model.definition.id) {
      throw new NexumApplicationModelPoolError("model_id_mismatch", `${role} 模型 ID 与定义不一致：${model.modelID}`)
    }
    if (ids.has(model.modelID)) {
      throw new NexumApplicationModelPoolError("duplicate_model_id", `${role} 模型池中的模型 ID 重复：${model.modelID}`)
    }
    ids.add(model.modelID)
    if (role === "llm") {
      if (!model.definition.outputModalities.includes("text") || !model.definition.capabilities.includes("text")) {
        throw new NexumApplicationModelPoolError("invalid_role_capability", `llm 模型必须支持 text 输出和 text 能力：${model.modelID}`)
      }
      continue
    }
    if (!model.definition.inputModalities.includes("image") || !model.definition.capabilities.includes("vision")) {
      throw new NexumApplicationModelPoolError("invalid_role_capability", `multimodal 模型必须支持 image 输入和 vision 能力：${model.modelID}`)
    }
  }
}

function validateDefault(role: NexumApplicationModelRole, models: readonly NexumApplicationModel[], modelID: string): void {
  if (!models.some((model) => model.modelID === modelID)) {
    throw new NexumApplicationModelPoolError("default_model_not_found", `${role} 默认模型不存在：${modelID}`)
  }
}

function matchesSnapshot(definition: NexumModelDefinition, snapshot: NexumModelSnapshot): boolean {
  return snapshot.modelID === definition.id
    && (snapshot.adapterID === undefined || snapshot.adapterID === definition.adapterID)
    && (snapshot.presetID === undefined || snapshot.presetID === definition.presetID)
    && (snapshot.protocol === undefined || snapshot.protocol === definition.protocol)
    && snapshot.kind === definition.kind
    && (snapshot.modelType === undefined || snapshot.modelType === definition.modelType)
    && (snapshot.inputModalities === undefined || sameValues(snapshot.inputModalities, definition.inputModalities))
    && (snapshot.outputModalities === undefined || sameValues(snapshot.outputModalities, definition.outputModalities))
    && sameValues(snapshot.capabilities, definition.capabilities)
    && snapshot.contextWindow === definition.contextWindow
    && snapshot.maxOutputTokens === definition.maxOutputTokens
    && snapshot.configDigest === createNexumApplicationModelDigest(definition)
}

function sameValues(left: readonly string[], right: readonly string[]): boolean {
  const sortedLeft = [...left].sort()
  const sortedRight = [...right].sort()
  return sortedLeft.length === sortedRight.length && sortedLeft.every((value, index) => value === sortedRight[index])
}
