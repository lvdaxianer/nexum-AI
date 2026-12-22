export type NexumCapabilityKind = "skill" | "plugin" | "mcp"
export type NexumCapabilityTrust = "builtin" | "verified" | "local" | "unknown" | "blocked"
export type NexumCapabilityManifestStatus = "ready" | "review_required" | "unavailable" | "blocked"

export interface NexumCapabilityManifest {
  readonly capabilityID: string
  readonly kind: NexumCapabilityKind
  readonly name: string
  readonly version: string
  readonly source: string
  readonly digest: string
  readonly capabilities: readonly string[]
  readonly declaredPermissions: readonly string[]
  readonly trust: NexumCapabilityTrust
  readonly status: NexumCapabilityManifestStatus
  readonly createdAt: string
  readonly updatedAt: string
}

export interface NexumSessionCapabilityPin {
  readonly sessionID: string
  readonly capabilityID: string
  readonly manifestDigest: string
  readonly status: "active" | "review_required" | "unavailable"
  readonly updatedAt: string
}

export interface NexumCapabilityManifestStore {
  readonly upsert: (manifest: NexumCapabilityManifest) => Promise<NexumCapabilityManifest>
  readonly list: () => Promise<readonly NexumCapabilityManifest[]>
  readonly get: (capabilityID: string) => Promise<NexumCapabilityManifest | undefined>
  readonly pin: (pin: NexumSessionCapabilityPin) => Promise<NexumSessionCapabilityPin>
  readonly listPins: (sessionID: string) => Promise<readonly NexumSessionCapabilityPin[]>
  readonly deleteSession: (sessionID: string) => Promise<void>
}
