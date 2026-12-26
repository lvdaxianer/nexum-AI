import type { NexumInteraction, NexumSessionState } from "@nexum/client"

type ChatInteraction = NexumInteraction
type ChatStateSnapshot = NexumSessionState
type InteractionState = Pick<ChatStateSnapshot, "pendingPermissions" | "pendingQuestions" | "recoveryRequired">

export type PendingInteractionProjection = {
  readonly permissions: readonly ChatStateSnapshot["pendingPermissions"][number][]
  readonly questions: readonly ChatStateSnapshot["pendingQuestions"][number][]
  readonly recoveryRequired: readonly NonNullable<ChatStateSnapshot["recoveryRequired"]>[number][]
}

export function projectPendingInteractions(
  state: InteractionState,
  interactions?: readonly ChatInteraction[],
): PendingInteractionProjection
export function projectPendingInteractions(
  state: InteractionState,
  interactions: readonly ChatInteraction[] | undefined,
  generation?: { readonly expectedGeneration: number; readonly currentGeneration: number },
): PendingInteractionProjection | undefined
export function projectPendingInteractions(
  state: InteractionState,
  interactions: readonly ChatInteraction[] | undefined,
  generation?: { readonly expectedGeneration: number; readonly currentGeneration: number },
): PendingInteractionProjection | undefined {
  if (generation && generation.expectedGeneration !== generation.currentGeneration) return undefined

  const snapshotRequestIDs = new Set(interactions?.map((interaction) => interaction.requestID))
  const permissions = state.pendingPermissions.filter((request) => !snapshotRequestIDs.has(request.id))
  const questions = state.pendingQuestions.filter((request) => !snapshotRequestIDs.has(request.id))
  const recoveryRequired = [...(state.recoveryRequired ?? [])]

  for (const interaction of interactions ?? []) {
    if (interaction.status === "pending") {
      if (interaction.kind === "permission" && !permissions.some((request) => request.id === interaction.requestID)) {
        permissions.push({
          id: interaction.requestID,
          sessionID: interaction.sessionID,
          action: interaction.action,
          resource: interaction.resource,
          ...(interaction.reason === undefined ? {} : { reason: interaction.reason }),
        })
      }
      if (interaction.kind === "question" && !questions.some((request) => request.id === interaction.requestID)) {
        questions.push({
          id: interaction.requestID,
          sessionID: interaction.sessionID,
          toolCallID: interaction.toolCallID,
          questions: interaction.questions,
        })
      }
      continue
    }
    if (!recoveryRequired.some((record) => record.requestID === interaction.requestID)) {
      recoveryRequired.push({
        requestID: interaction.requestID,
        sessionID: interaction.sessionID,
        kind: interaction.kind,
        status: interaction.status,
        updatedAt: interaction.updatedAt,
      })
    }
  }

  return { permissions, questions, recoveryRequired }
}

export function statusForPendingInteractions<T extends string>(baseStatus: T, projection: PendingInteractionProjection): T | "awaiting permission" | "awaiting question" | "recovering" {
  if (projection.questions.length > 0) return "awaiting question"
  if (projection.permissions.length > 0) return "awaiting permission"
  if (projection.recoveryRequired.length > 0 && (baseStatus === "running" || baseStatus === "waiting")) return "recovering"
  return baseStatus
}
