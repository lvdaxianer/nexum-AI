export type NexumWorkspaceProviderErrorCode = "not_found" | "conflict" | "provision_failed" | "cleanup_failed"

export class NexumWorkspaceProviderError extends Error {
  constructor(readonly code: NexumWorkspaceProviderErrorCode, message: string) {
    super(`${code}: ${message}`)
    this.name = "NexumWorkspaceProviderError"
  }
}

export type NexumWorkspaceProvisionInput = {
  readonly workspaceID: string
  readonly sourceDirectory: string
  readonly workspaceDirectory: string
  readonly baselineRevision?: string
  readonly branch?: string
}

export type NexumWorkspaceProvisionResult = {
  readonly path: string
  readonly baselineRevision: string
  readonly branch?: string
}

export type NexumWorkspaceIntegrationInput = {
  readonly workspaceID: string
  readonly sourceDirectory: string
}

export type NexumWorkspaceIntegrationResult =
  | { readonly status: "integrated"; readonly integrationRevision?: string }
  | { readonly status: "conflicted"; readonly failureCode: string }

export type NexumWorkspaceCleanupInput = {
  readonly workspaceID: string
  readonly workspaceDirectory: string
}

export type NexumWorkspaceCleanupResult =
  | { readonly status: "cleaned" }
  | { readonly status: "failed"; readonly failureCode: string }

export interface NexumWorkspaceProvider {
  readonly backend: "git" | "filesystem"
  readonly provision: (input: NexumWorkspaceProvisionInput) => Promise<NexumWorkspaceProvisionResult>
  readonly integrate: (input: NexumWorkspaceIntegrationInput) => Promise<NexumWorkspaceIntegrationResult>
  readonly cleanup: (input: NexumWorkspaceCleanupInput) => Promise<NexumWorkspaceCleanupResult>
}
