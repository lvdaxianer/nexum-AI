import { createHash, randomUUID } from "node:crypto"
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises"
import { join, resolve, sep } from "node:path"
import {
  NEXUM_ATTACHMENT_RESOURCE_STATUSES,
  type NexumAttachmentResourceChunkResult,
  type NexumAttachmentResourceCreateInput,
  type NexumAttachmentResourceRef,
  type NexumAttachmentResourceStatus,
} from "@nexum/protocol"

const DEFAULT_MAX_RESOURCE_BYTES = 512 * 1024 * 1024
const DEFAULT_MAX_CHUNK_BYTES = 8 * 1024 * 1024
const SHA256_LENGTH = 64
const RESOURCE_ID_PREFIX = "att_"

export type AttachmentResourceStoreErrorCode =
  | "invalid"
  | "not_found"
  | "not_ready"
  | "chunk_conflict"
  | "too_large"
  | "checksum_mismatch"

export class AttachmentResourceStoreError extends Error {
  readonly code: AttachmentResourceStoreErrorCode

  /** 创建附件资源存储的稳定业务错误。 */
  constructor(code: AttachmentResourceStoreErrorCode, message: string) {
    super(message)
    this.name = "AttachmentResourceStoreError"
    this.code = code
  }
}

export type AttachmentResourceStoreOptions = {
  readonly root: string
  readonly maxResourceBytes?: number
  readonly maxChunkBytes?: number
  readonly ttlMs?: number
}

export type AttachmentResourceStore = {
  readonly create: (input: NexumAttachmentResourceCreateInput & { readonly sessionID: string; readonly idempotencyKey?: string }) => Promise<NexumAttachmentResourceRef>
  readonly putChunk: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly chunkIndex: number
    readonly bytes: Uint8Array
    readonly checksum?: string
  }) => Promise<NexumAttachmentResourceChunkResult>
  readonly complete: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly checksum?: string
  }) => Promise<NexumAttachmentResourceRef>
  readonly get: (sessionID: string, attachmentID: string) => Promise<NexumAttachmentResourceRef | undefined>
  readonly cancel: (sessionID: string, attachmentID: string) => Promise<NexumAttachmentResourceRef>
}

type ChunkManifest = {
  readonly sizeBytes: number
  readonly checksum: string
}

type ResourceManifest = Omit<NexumAttachmentResourceRef, "receivedBytes"> & {
  readonly sessionID: string
  readonly createdAt: string
  readonly expiresAt: string
  readonly idempotencyKey?: string
  readonly checksum?: string
  readonly chunkSizeBytes: number
  readonly chunks: Readonly<Record<string, ChunkManifest>>
  readonly receivedBytes: number
}

/** 创建基于 Runtime 文件目录的附件资源存储。 */
export function createFileAttachmentResourceStore(options: AttachmentResourceStoreOptions): AttachmentResourceStore {
  const maxResourceBytes = options.maxResourceBytes ?? DEFAULT_MAX_RESOURCE_BYTES
  const maxChunkBytes = options.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES
  const ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000
  const locks = new Map<string, Promise<void>>()

  return {
    create: (input) => withLock(locks, `${input.sessionID}:create`, () => createResource(options.root, maxResourceBytes, maxChunkBytes, ttlMs, input)),
    putChunk: (input) => withLock(locks, `${input.sessionID}:${input.attachmentID}`, () => putResourceChunk(options.root, maxResourceBytes, maxChunkBytes, input)),
    complete: (input) => withLock(locks, `${input.sessionID}:${input.attachmentID}`, () => completeResource(options.root, maxChunkBytes, input)),
    get: (sessionID, attachmentID) => readResourceManifest(options.root, sessionID, attachmentID),
    cancel: (sessionID, attachmentID) => withLock(locks, `${sessionID}:${attachmentID}`, () => cancelResource(options.root, sessionID, attachmentID)),
  }
}

async function createResource(
  root: string,
  maxResourceBytes: number,
  maxChunkBytes: number,
  ttlMs: number,
  input: NexumAttachmentResourceCreateInput & { readonly sessionID: string; readonly idempotencyKey?: string },
): Promise<NexumAttachmentResourceRef> {
  validateCreateInput(input, maxResourceBytes)
  const attachmentID = input.idempotencyKey
    ? `${RESOURCE_ID_PREFIX}${sha256(new TextEncoder().encode(`${input.sessionID}:${input.idempotencyKey}`)).slice(0, 32)}`
    : `${RESOURCE_ID_PREFIX}${randomUUID()}`
  const directory = resourceDirectory(root, input.sessionID, attachmentID)
  const existing = await readExistingResource(directory)
  if (existing) return assertIdempotentCreate(existing, input)
  const createdAt = new Date().toISOString()
  const manifest: ResourceManifest = {
    attachmentID,
    sessionID: input.sessionID,
    name: input.name,
    mime: input.mime.toLowerCase(),
    sizeBytes: input.sizeBytes,
    receivedBytes: 0,
    status: "uploading",
    createdAt,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(input.sha256 ? { checksum: input.sha256.toLowerCase() } : {}),
    chunkSizeBytes: maxChunkBytes,
    chunks: {},
  }
  await mkdir(directory, { recursive: true })
  await writeManifest(directory, manifest)
  const handle = await open(join(directory, "source.part"), "w+")
  await handle.truncate(input.sizeBytes)
  await handle.close()
  return toResourceRef(manifest)
}

async function putResourceChunk(
  root: string,
  maxResourceBytes: number,
  maxChunkBytes: number,
  input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly chunkIndex: number
    readonly bytes: Uint8Array
    readonly checksum?: string
  },
): Promise<NexumAttachmentResourceChunkResult> {
  const directory = resourceDirectory(root, input.sessionID, input.attachmentID)
  const manifest = await requireManifest(directory)
  validateChunkInput(manifest, input, maxResourceBytes, maxChunkBytes)
  const checksum = sha256(input.bytes)
  if (input.checksum && input.checksum.toLowerCase() !== checksum) throw new AttachmentResourceStoreError("checksum_mismatch", "chunk 校验失败")
  const existing = manifest.chunks[String(input.chunkIndex)]
  if (existing) {
    if (existing.checksum !== checksum || existing.sizeBytes !== input.bytes.byteLength) {
      throw new AttachmentResourceStoreError("chunk_conflict", "chunk 已存在且内容不一致")
    }
    return toChunkResult(manifest, input.chunkIndex, existing.sizeBytes)
  }
  const handle = await open(join(directory, "source.part"), "r+")
  await handle.write(input.bytes, 0, input.bytes.byteLength, input.chunkIndex * maxChunkBytes)
  await handle.close()
  const chunks = { ...manifest.chunks, [String(input.chunkIndex)]: { sizeBytes: input.bytes.byteLength, checksum } }
  const updated = { ...manifest, chunks, receivedBytes: manifest.receivedBytes + input.bytes.byteLength }
  await writeManifest(directory, updated)
  return toChunkResult(updated, input.chunkIndex, input.bytes.byteLength)
}

async function completeResource(
  root: string,
  maxChunkBytes: number,
  input: { readonly sessionID: string; readonly attachmentID: string; readonly checksum?: string },
): Promise<NexumAttachmentResourceRef> {
  const directory = resourceDirectory(root, input.sessionID, input.attachmentID)
  const manifest = await requireManifest(directory)
  if (manifest.status !== "uploading") throw new AttachmentResourceStoreError("not_ready", "附件当前不可完成上传")
  const expectedChunks = Math.ceil(manifest.sizeBytes / maxChunkBytes)
  if (manifest.receivedBytes !== manifest.sizeBytes || Object.keys(manifest.chunks).length !== expectedChunks) {
    throw new AttachmentResourceStoreError("invalid", "附件分块尚未完整上传")
  }
  const source = await readFile(join(directory, "source.part"))
  const checksum = sha256(source)
  const expectedChecksum = input.checksum?.toLowerCase() ?? manifest.checksum
  if (expectedChecksum && expectedChecksum !== checksum) {
    const failed = { ...manifest, status: "failed" as const, errorCode: "NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH" as const }
    await writeManifest(directory, failed)
    throw new AttachmentResourceStoreError("checksum_mismatch", "附件校验失败")
  }
  const ready = { ...manifest, status: "parsing" as const, checksum }
  await writeManifest(directory, ready)
  return toResourceRef(ready)
}

async function cancelResource(root: string, sessionID: string, attachmentID: string): Promise<NexumAttachmentResourceRef> {
  const directory = resourceDirectory(root, sessionID, attachmentID)
  const manifest = await requireManifest(directory)
  if (manifest.status === "ready" || manifest.status === "expired") throw new AttachmentResourceStoreError("not_ready", "附件当前不可取消")
  const cancelled = { ...manifest, status: "cancelled" as const }
  await writeManifest(directory, cancelled)
  return toResourceRef(cancelled)
}

async function readResourceManifest(root: string, sessionID: string, attachmentID: string): Promise<NexumAttachmentResourceRef | undefined> {
  const directory = resourceDirectory(root, sessionID, attachmentID)
  try {
    const manifest = await readManifest(directory)
    if (Date.parse(manifest.expiresAt) <= Date.now() && manifest.status !== "expired") {
      const expired = { ...manifest, status: "expired" as const }
      await writeManifest(directory, expired)
      return toResourceRef(expired)
    }
    return toResourceRef(manifest)
  } catch (error) {
    if (isMissingFile(error)) return undefined
    throw error
  }
}

async function requireManifest(directory: string): Promise<ResourceManifest> {
  try {
    return await readManifest(directory)
  } catch (error) {
    if (isMissingFile(error)) throw new AttachmentResourceStoreError("not_found", "附件资源不存在")
    throw error
  }
}

async function readManifest(directory: string): Promise<ResourceManifest> {
  const value: unknown = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"))
  if (!isResourceManifest(value)) throw new AttachmentResourceStoreError("invalid", "附件资源清单无效")
  return value
}

async function writeManifest(directory: string, manifest: ResourceManifest): Promise<void> {
  const target = join(directory, "manifest.json")
  const temporary = join(directory, `.manifest-${randomUUID()}.tmp`)
  await writeFile(temporary, JSON.stringify(manifest), "utf8")
  await rename(temporary, target)
}

function validateCreateInput(input: NexumAttachmentResourceCreateInput & { readonly sessionID: string }, maxResourceBytes: number): void {
  if (!input.sessionID || !input.name || input.name.length > 255 || /[\\/]/.test(input.name)) throw new AttachmentResourceStoreError("invalid", "附件名称无效")
  if (!isMime(input.mime) || !Number.isSafeInteger(input.sizeBytes) || input.sizeBytes < 0) throw new AttachmentResourceStoreError("invalid", "附件元数据无效")
  if (input.sizeBytes > maxResourceBytes) throw new AttachmentResourceStoreError("too_large", "附件超过 Runtime 大小限制")
  if (input.sha256 && !isChecksum(input.sha256)) throw new AttachmentResourceStoreError("invalid", "附件校验值无效")
}

async function readExistingResource(directory: string): Promise<ResourceManifest | undefined> {
  try {
    return await readManifest(directory)
  } catch (error) {
    if (isMissingFile(error)) return undefined
    throw error
  }
}

function assertIdempotentCreate(existing: ResourceManifest, input: NexumAttachmentResourceCreateInput & { readonly sessionID: string; readonly idempotencyKey?: string }): NexumAttachmentResourceRef {
  if (existing.sessionID !== input.sessionID || existing.idempotencyKey !== input.idempotencyKey || existing.name !== input.name || existing.mime !== input.mime.toLowerCase() || existing.sizeBytes !== input.sizeBytes || existing.checksum !== input.sha256?.toLowerCase()) {
    throw new AttachmentResourceStoreError("chunk_conflict", "幂等键已被不同附件资源使用")
  }
  return toResourceRef(existing)
}

function validateChunkInput(
  manifest: ResourceManifest,
  input: { readonly chunkIndex: number; readonly bytes: Uint8Array },
  maxResourceBytes: number,
  maxChunkBytes: number,
): void {
  if (manifest.sizeBytes > maxResourceBytes || !Number.isSafeInteger(input.chunkIndex) || input.chunkIndex < 0 || input.bytes.byteLength > maxChunkBytes) {
    throw new AttachmentResourceStoreError("invalid", "附件 chunk 参数无效")
  }
  const expectedChunks = Math.ceil(manifest.sizeBytes / maxChunkBytes)
  if (input.chunkIndex >= expectedChunks || input.bytes.byteLength !== expectedChunkBytes(manifest.sizeBytes, maxChunkBytes, input.chunkIndex)) {
    throw new AttachmentResourceStoreError("invalid", "附件 chunk 大小或序号无效")
  }
  if (manifest.status !== "uploading") throw new AttachmentResourceStoreError("not_ready", "附件当前不可写入")
}

function expectedChunkBytes(sizeBytes: number, chunkSizeBytes: number, chunkIndex: number): number {
  const remaining = sizeBytes - chunkIndex * chunkSizeBytes
  return Math.min(chunkSizeBytes, remaining)
}

function toResourceRef(manifest: ResourceManifest): NexumAttachmentResourceRef {
  const { sessionID: _sessionID, createdAt: _createdAt, expiresAt: _expiresAt, idempotencyKey: _idempotencyKey, checksum: _checksum, chunkSizeBytes: _chunkSizeBytes, chunks: _chunks, ...resource } = manifest
  return resource
}

function toChunkResult(manifest: ResourceManifest, chunkIndex: number, acceptedBytes: number): NexumAttachmentResourceChunkResult {
  return {
    attachmentID: manifest.attachmentID,
    chunkIndex,
    acceptedBytes,
    receivedBytes: manifest.receivedBytes,
    totalBytes: manifest.sizeBytes,
    status: manifest.status,
  }
}

function resourceDirectory(root: string, sessionID: string, attachmentID: string): string {
  const directory = resolve(root, sessionID, attachmentID)
  const resolvedRoot = resolve(root) + sep
  if (!directory.startsWith(resolvedRoot)) throw new AttachmentResourceStoreError("invalid", "附件资源路径无效")
  return directory
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

function isMime(value: string): boolean {
  return /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(value)
}

function isChecksum(value: string): boolean {
  return value.length === SHA256_LENGTH && /^[a-f\d]+$/i.test(value)
}

function isResourceManifest(value: unknown): value is ResourceManifest {
  if (!value || typeof value !== "object") return false
  const manifest = value as Partial<ResourceManifest>
  return typeof manifest.attachmentID === "string" && typeof manifest.sessionID === "string" &&
    typeof manifest.name === "string" && typeof manifest.mime === "string" &&
    typeof manifest.sizeBytes === "number" && typeof manifest.receivedBytes === "number" &&
    isResourceStatus(manifest.status) && typeof manifest.createdAt === "string" &&
    typeof manifest.expiresAt === "string" && typeof manifest.chunkSizeBytes === "number" &&
    !!manifest.chunks && typeof manifest.chunks === "object"
}

function isResourceStatus(value: unknown): value is NexumAttachmentResourceStatus {
  return typeof value === "string" && (NEXUM_ATTACHMENT_RESOURCE_STATUSES as readonly string[]).includes(value)
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT"
}

async function withLock<T>(locks: Map<string, Promise<void>>, key: string, operation: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve()
  let release: () => void = () => undefined
  const current = new Promise<void>((resolveCurrent) => {
    release = resolveCurrent
  })
  const queued = previous.then(() => current)
  locks.set(key, queued)
  await previous
  try {
    return await operation()
  } finally {
    release()
    if (locks.get(key) === queued) locks.delete(key)
  }
}
