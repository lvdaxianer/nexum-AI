/** Skill Metadata Index 的内存和 JSON 文件持久化实现。 */

import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type {
  NexumSkillMetadata,
  NexumSkillMetadataQuery,
  NexumSkillMetadataStore,
  NexumSkillOwner,
} from "@nexum/core"

const FILE_VERSION = 1

/** 文件 Metadata Index 的配置。 */
export interface FileSkillMetadataStoreOptions {
  readonly filePath: string
}

/** 创建进程内 Skill Metadata Index。 */
export function createInMemorySkillMetadataStore(): NexumSkillMetadataStore {
  let metadata = new Map<string, NexumSkillMetadata>()
  return {
    list: async (query) => filterMetadata([...metadata.values()], query).map(cloneMetadataRequired),
    get: async (owner, skillID) => cloneMetadata(metadata.get(metadataKey(owner, skillID))),
    upsert: async (value) => {
      validateMetadata(value)
      metadata = new Map(metadata).set(metadataKey(value, value.id), cloneMetadata(value)!)
    },
    remove: async (owner, skillID) => {
      metadata = new Map(metadata)
      metadata.delete(metadataKey(owner, skillID))
    },
    deleteSession: async (sessionID) => {
      metadata = new Map([...metadata].filter(([key, value]) => key !== metadataKey({ namespace: "session", sessionID }, value.id)))
    },
  }
}

/** 创建基于 JSON 文件的 Skill Metadata Index。 */
export function createFileSkillMetadataStore(options: FileSkillMetadataStoreOptions): NexumSkillMetadataStore {
  let loaded: Promise<Map<string, NexumSkillMetadata>> | undefined
  let writeQueue: Promise<void> = Promise.resolve()

  const load = async () => {
    if (!loaded) loaded = readMetadataFile(options.filePath)
    return loaded
  }
  const write = async (operation: (metadata: Map<string, NexumSkillMetadata>) => void) => {
    const next = writeQueue.then(async () => {
      const metadata = new Map(await load())
      operation(metadata)
      await writeMetadataFile(options.filePath, metadata)
      loaded = Promise.resolve(metadata)
    })
    writeQueue = next.then(() => undefined, () => undefined)
    await next
  }

  return {
    list: async (query) => filterMetadata([...((await load()).values())], query).map(cloneMetadataRequired),
    get: async (owner, skillID) => cloneMetadata((await load()).get(metadataKey(owner, skillID))),
    upsert: async (value) => {
      validateMetadata(value)
      await write((metadata) => metadata.set(metadataKey(value, value.id), cloneMetadata(value)!))
    },
    remove: async (owner, skillID) => write((metadata) => metadata.delete(metadataKey(owner, skillID))),
    deleteSession: async (sessionID) => write((metadata) => {
      [...metadata].filter(([key, value]) => key === metadataKey({ namespace: "session", sessionID }, value.id)).forEach(([key]) => metadata.delete(key))
    }),
  }
}

function metadataKey(owner: NexumSkillOwner | NexumSkillMetadata, skillID: string): string {
  return owner.namespace === "global" ? `global:${skillID}` : `session:${owner.sessionID}:${skillID}`
}

function filterMetadata(metadata: readonly NexumSkillMetadata[], query?: NexumSkillMetadataQuery): NexumSkillMetadata[] {
  return metadata
    .filter((value) => query?.namespace === undefined || value.namespace === query.namespace)
    .filter((value) => query?.sessionID === undefined || value.sessionID === query.sessionID)
    .sort((left, right) => metadataKey(left, left.id).localeCompare(metadataKey(right, right.id)))
}

function cloneMetadata(value: NexumSkillMetadata | undefined): NexumSkillMetadata | undefined {
  if (!value) return undefined
  return {
    ...value,
    files: [...value.files],
    diagnostics: [...value.diagnostics],
    ...(value.toolDeclarations ? { toolDeclarations: value.toolDeclarations.map((item) => ({ providerID: item.providerID, names: [...item.names] })) } : {}),
  }
}

function cloneMetadataRequired(value: NexumSkillMetadata): NexumSkillMetadata {
  return cloneMetadata(value)!
}

function validateMetadata(value: NexumSkillMetadata): void {
  if (!value.id || !value.name || !value.path || !value.digest || !value.updatedAt) throw new Error("Skill metadata 无效")
  if (value.namespace === "session" && !value.sessionID) throw new Error("Session Skill metadata 缺少 sessionID")
  if (value.namespace === "global" && value.sessionID !== undefined) throw new Error("Global Skill metadata 不得包含 sessionID")
}

async function readMetadataFile(filePath: string): Promise<Map<string, NexumSkillMetadata>> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => isMissingFile(error) ? undefined : Promise.reject(error))
  if (text === undefined) return new Map()
  try {
    const payload = JSON.parse(text) as unknown
    if (!isMetadataFile(payload)) return new Map()
    return new Map(payload.metadata.map((value) => [metadataKey(value, value.id), value]))
  } catch {
    return new Map()
  }
}

async function writeMetadataFile(filePath: string, metadata: ReadonlyMap<string, NexumSkillMetadata>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  const payload = JSON.stringify({ version: FILE_VERSION, metadata: filterMetadata([...metadata.values()]) }, null, 2)
  await writeFile(temporaryPath, `${payload}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function isMetadataFile(value: unknown): value is { readonly version: 1; readonly metadata: readonly NexumSkillMetadata[] } {
  return isRecord(value) && value.version === FILE_VERSION && Array.isArray(value.metadata) && value.metadata.every(isMetadata)
}

function isMetadata(value: unknown): value is NexumSkillMetadata {
  if (!isRecord(value)) return false
  return typeof value.id === "string" && typeof value.name === "string" && typeof value.description === "string" &&
    typeof value.path === "string" && (value.namespace === "global" || value.namespace === "session") &&
    (value.namespace === "global" ? value.sessionID === undefined : typeof value.sessionID === "string") &&
    typeof value.digest === "string" && typeof value.fileCount === "number" && Array.isArray(value.files) &&
    value.files.every((item) => typeof item === "string") && Array.isArray(value.diagnostics) &&
    value.diagnostics.every((item) => typeof item === "string") && (value.status === "ready" || value.status === "invalid" || value.status === "conflict") &&
    (value.sourceKind === "builtin" || value.sourceKind === "registered") && typeof value.registeredAt === "string" && typeof value.updatedAt === "string"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isMissingFile(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT"
}
