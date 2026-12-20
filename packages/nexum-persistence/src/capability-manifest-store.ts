import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { randomUUID } from "node:crypto"
import type { NexumCapabilityManifest, NexumCapabilityManifestStore, NexumSessionCapabilityPin } from "@nexum/core"

export interface FileCapabilityManifestStoreOptions { readonly filePath: string }

export function createInMemoryCapabilityManifestStore(): NexumCapabilityManifestStore {
  return createStore(new Map(), new Map())
}

export function createFileCapabilityManifestStore(options: FileCapabilityManifestStoreOptions): NexumCapabilityManifestStore {
  let loaded: Promise<{ manifests: Map<string, NexumCapabilityManifest>; pins: Map<string, NexumSessionCapabilityPin> }> | undefined
  let writeQueue = Promise.resolve()
  const read = async () => loaded ??= readFileStore(options.filePath)
  const write = async (value: { manifests: Map<string, NexumCapabilityManifest>; pins: Map<string, NexumSessionCapabilityPin> }) => {
    const operation = writeQueue.then(async () => {
      await mkdir(dirname(options.filePath), { recursive: true })
      const temporary = `${options.filePath}.${randomUUID()}.tmp`
      await writeFile(temporary, `${JSON.stringify({ version: 1, manifests: [...value.manifests.values()], pins: [...value.pins.values()] })}\n`, { encoding: "utf8", mode: 0o600 })
      await rename(temporary, options.filePath)
      loaded = Promise.resolve({ manifests: new Map(value.manifests), pins: new Map(value.pins) })
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createStore(new Map(), new Map(), read, write)
}

type CapabilityState = { manifests: Map<string, NexumCapabilityManifest>; pins: Map<string, NexumSessionCapabilityPin> }

function createStore(
  initialManifests: Map<string, NexumCapabilityManifest>,
  initialPins: Map<string, NexumSessionCapabilityPin>,
  read: () => Promise<CapabilityState> = async () => ({ manifests: initialManifests, pins: initialPins }),
  write: (value: CapabilityState) => Promise<void> = async () => undefined,
): NexumCapabilityManifestStore {
  let queue = Promise.resolve()
  const exclusive = <T>(operation: () => Promise<T>) => { const current = queue.then(operation, operation); queue = current.then(() => undefined, () => undefined); return current }
  return {
    upsert: (manifest) => exclusive(async () => { const value = await read(); value.manifests.set(manifest.capabilityID, manifest); await write(value); return manifest }),
    async list() { return [...(await read()).manifests.values()] },
    async get(capabilityID) { return (await read()).manifests.get(capabilityID) },
    pin: (pin) => exclusive(async () => { const value = await read(); value.pins.set(`${pin.sessionID}:${pin.capabilityID}`, pin); await write(value); return pin }),
    async listPins(sessionID) { return [...(await read()).pins.values()].filter((pin) => pin.sessionID === sessionID) },
    deleteSession: (sessionID) => exclusive(async () => { const value = await read(); [...value.pins].filter(([, pin]) => pin.sessionID === sessionID).forEach(([key]) => value.pins.delete(key)); await write(value) }),
  }
}

async function readFileStore(filePath: string): Promise<{ manifests: Map<string, NexumCapabilityManifest>; pins: Map<string, NexumSessionCapabilityPin> }> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => isMissingFile(error) ? undefined : Promise.reject(error))
  if (text === undefined) return { manifests: new Map(), pins: new Map() }
  const payload = JSON.parse(text) as { version?: number; manifests?: readonly NexumCapabilityManifest[]; pins?: readonly NexumSessionCapabilityPin[] }
  if (payload.version !== 1 || !Array.isArray(payload.manifests) || !Array.isArray(payload.pins)) throw new Error("Capability manifest 文件格式无效")
  return { manifests: new Map(payload.manifests.map((item) => [item.capabilityID, item])), pins: new Map(payload.pins.map((item) => [`${item.sessionID}:${item.capabilityID}`, item])) }
}

function isMissingFile(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT" }
