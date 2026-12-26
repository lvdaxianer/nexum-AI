import { expect, test } from "bun:test"
import { projectPendingInteractions, statusForPendingInteractions } from "../src/interaction-recovery.ts"
import type { ChatStateSnapshot } from "../src/index.ts"

test("projects pending interactions from the refresh snapshot and keeps recovery records non-actionable", () => {
  const state = {
    pendingPermissions: [],
    pendingQuestions: [],
    recoveryRequired: [],
  } satisfies Pick<ChatStateSnapshot, "pendingPermissions" | "pendingQuestions" | "recoveryRequired">
  const projected = projectPendingInteractions(state, [
    {
      requestID: "permission_001",
      sessionID: "session_001",
      kind: "permission",
      status: "pending",
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:01.000Z",
      action: "shell",
      resource: "pwd",
      reason: "需要检查目录",
    },
    {
      requestID: "question_001",
      sessionID: "session_001",
      kind: "question",
      status: "recovery_required",
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:01.000Z",
      toolCallID: "tool_001",
      questions: [{ header: "确认", question: "继续吗？", options: [{ label: "是", description: "继续" }] }],
    },
  ])

  expect(projected.permissions).toEqual([{ id: "permission_001", sessionID: "session_001", action: "shell", resource: "pwd", reason: "需要检查目录" }])
  expect(projected.questions).toEqual([])
  expect(projected.recoveryRequired).toEqual([{ requestID: "question_001", sessionID: "session_001", kind: "question", status: "recovery_required", updatedAt: "2026-12-26T00:00:01.000Z" }])
  expect(statusForPendingInteractions("running", projected)).toBe("awaiting permission")
})

test("clears stale waiting status and ignores an older interaction refresh generation", () => {
  const state = {
    pendingPermissions: [],
    pendingQuestions: [],
    recoveryRequired: [],
  } satisfies Pick<ChatStateSnapshot, "pendingPermissions" | "pendingQuestions" | "recoveryRequired">
  const projected = projectPendingInteractions(state, [])

  expect(statusForPendingInteractions("running", projected)).toBe("running")
  expect(projectPendingInteractions(state, [], { expectedGeneration: 2, currentGeneration: 3 })).toBeUndefined()
})

test("marks a running session with recovered interaction records as recovering instead of waiting forever", () => {
  const projection = projectPendingInteractions({ pendingPermissions: [], pendingQuestions: [], recoveryRequired: [] }, [
    {
      requestID: "permission_001",
      sessionID: "session_001",
      kind: "permission",
      status: "recovery_required",
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:01.000Z",
      action: "shell",
      resource: "pwd",
    },
  ])

  expect(statusForPendingInteractions("running", projection)).toBe("recovering")
})

test("treats the interaction snapshot as authoritative for terminal requests", () => {
  const projected = projectPendingInteractions(
    {
      pendingPermissions: [{ id: "permission_001", sessionID: "session_001", action: "shell", resource: "pwd" }],
      pendingQuestions: [],
      recoveryRequired: [],
    },
    [{
      requestID: "permission_001",
      sessionID: "session_001",
      kind: "permission",
      status: "recovery_required",
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:01.000Z",
      action: "shell",
      resource: "pwd",
    }],
  )

  expect(projected.permissions).toEqual([])
  expect(projected.recoveryRequired).toEqual([{ requestID: "permission_001", sessionID: "session_001", kind: "permission", status: "recovery_required", updatedAt: "2026-12-26T00:00:01.000Z" }])
  expect(statusForPendingInteractions("running", projected)).toBe("recovering")
})
