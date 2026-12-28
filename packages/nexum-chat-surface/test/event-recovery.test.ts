import { expect, test } from "bun:test"
import { createEventConnectionCoordinator, createSurfaceLifecycleTokens } from "../src/chat-event-recovery.ts"
import { rebuildChatSnapshot } from "../src/chat-surface.tsx"
import type { ChatItem } from "../src/chat-surface.tsx"
import type { ChatHistoryPage, ChatStateSnapshot } from "../src/index.ts"
import { chatSurfaceText } from "../src/i18n.ts"

test("rebuilds ChatSurface messages and interaction state from a completed snapshot", () => {
  const state = {
    session: {
      id: "session_001",
      name: "测试",
      directory: "/tmp/nexum",
      status: "completed",
      mode: "build",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:01.000Z",
    },
    canContinue: false,
    canCancel: false,
    pendingPermissions: [],
    pendingQuestions: [],
    lastSequence: 111,
  } satisfies ChatStateSnapshot
  const history = {
    messages: [
      { index: 1, message: { role: "user", content: "请完成任务" } },
      { index: 2, message: { role: "assistant", content: "任务已完成" } },
    ],
    total: 2,
    hasMore: false,
    snapshotID: "snapshot_111",
    lastSequence: 80,
  } satisfies ChatHistoryPage
  const snapshot = rebuildChatSnapshot({ history, state, locale: "zh-CN" })

  expect(snapshot.status).toBe("completed")
  expect(snapshot.canCancel).toBe(false)
  expect(snapshot.lastSequence).toBe(111)
  expect(snapshot.items.some((item) => item.thinking)).toBe(false)
  expect(snapshot.items.map((item) => item.content)).toEqual(["请完成任务", "任务已完成"])
})

test("preserves an optimistic user prompt when the recovery page omits it", () => {
  const current = [{
    id: "user:optimistic",
    kind: "user",
    title: "你",
    content: "刚刚的问题",
    sourceContent: "刚刚的问题",
    status: "completed",
    localTime: "当前",
    at: 100,
  }] satisfies ChatItem[]
  const snapshot = rebuildChatSnapshot({
    history: {
      messages: [{ index: 8, message: { role: "assistant", content: "回复已经开始" } }],
      total: 9,
      hasMore: true,
      nextBefore: 8,
      snapshotID: "snapshot_111",
      lastSequence: 111,
    },
    state: {
      session: {
        id: "session_001",
        name: "测试",
        directory: "/tmp/nexum",
        status: "running",
        mode: "build",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:01.000Z",
      },
      canContinue: false,
      canCancel: true,
      pendingPermissions: [],
      pendingQuestions: [],
      lastSequence: 111,
    } satisfies ChatStateSnapshot,
    currentItems: current,
    locale: "zh-CN",
  })

  expect(snapshot.items.filter((item) => item.kind === "user")).toHaveLength(1)
  expect(snapshot.items).toContainEqual(expect.objectContaining({ id: "user:optimistic", content: "刚刚的问题" }))
})

test("rebuilds pending permissions and questions from the recovered state", () => {
  const state = {
    session: {
      id: "session_001",
      name: "测试",
      directory: "/tmp/nexum",
      status: "running",
      mode: "plan",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:01.000Z",
    },
    canContinue: false,
    canCancel: true,
    pendingPermissions: [{ id: "permission_001", sessionID: "session_001", action: "shell", resource: "pwd" }],
    pendingQuestions: [{ id: "question_001", sessionID: "session_001", toolCallID: "tool_001", questions: [{ header: "确认", question: "继续吗？", options: [{ label: "是", description: "继续" }] }] }],
    lastSequence: 111,
  } satisfies ChatStateSnapshot
  const history = { messages: [], total: 0, hasMore: false, snapshotID: "snapshot_111" } satisfies ChatHistoryPage

  const snapshot = rebuildChatSnapshot({ history, state, locale: "zh-CN" })

  expect(snapshot.status).toBe("awaiting question")
  expect(snapshot.canCancel).toBe(true)
  expect(snapshot.permissions.map((item) => item.id)).toEqual(["permission_001"])
  expect(snapshot.questions.map((item) => item.id)).toEqual(["question_001"])
  expect(snapshot.items.map((item) => item.id)).toEqual(["permission:permission_001", "question:question_001"])
})

test("gap recovery restores a hidden child settlement from canonical history and terminal state", () => {
  const snapshot = rebuildChatSnapshot({
    state: {
      session: {
        id: "session_001",
        name: "测试",
        directory: "/tmp/nexum",
        status: "completed",
        mode: "build",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:02.000Z",
      },
      canContinue: false,
      canCancel: false,
      pendingPermissions: [],
      pendingQuestions: [],
      lastSequence: 120,
    },
    history: {
      messages: [
        { index: 1, message: { role: "user", source: "runtime", sourceID: "runtime:subagent-settlement:result_001", content: "子代理已完成：检查代码" } },
      ],
      total: 1,
      hasMore: false,
      snapshotID: "snapshot_120",
      lastSequence: 118,
    },
    locale: "zh-CN",
  })

  expect(snapshot.status).toBe("completed")
  expect(snapshot.lastSequence).toBe(120)
  expect(snapshot.items).toHaveLength(1)
  expect(snapshot.items[0]).toMatchObject({ kind: "status", title: "子代理结算", status: "completed" })
})

test("allows one active event connection and one pending reconnect", async () => {
  const coordinator = createEventConnectionCoordinator()

  expect(coordinator.begin()).toBe(true)
  expect(coordinator.begin()).toBe(false)
  expect(coordinator.schedule(() => undefined, 10)).toBe(false)
  let idle = false
  const waitForIdle = coordinator.waitForIdle().then(() => { idle = true })
  await Promise.resolve()
  expect(idle).toBe(false)
  coordinator.finish()
  await waitForIdle
  expect(idle).toBe(true)
  expect(coordinator.schedule(() => undefined, 10)).toBe(true)
  expect(coordinator.schedule(() => undefined, 10)).toBe(false)
  coordinator.cancel()
})

test("uses retryable copy for gap recovery failures", () => {
  expect(chatSurfaceText("zh-CN", "eventGapRecoveryFailed")).toContain("重试")
  expect(chatSurfaceText("en-US", "eventGapRecoveryFailed")).toContain("retry")
  expect(chatSurfaceText("ja-JP", "eventGapRecoveryFailed")).toContain("再試行")
})

test("keeps the business status when event-gap recovery fails", async () => {
  const source = await Bun.file(new URL("../src/chat-surface.tsx", import.meta.url)).text()

  expect(source).not.toContain('if (isEventGapError(error)) {\n          setStatus("failed")')
  expect(source).toContain('setStatus("recovering")')
  expect(source).toContain('setNotice(copy("eventRecovering"))')
  expect(source).toContain("await loadSubagents(id, currentLifecycle, true)")
})

test("invalidates the active lifecycle token permanently once disposed", () => {
  const tokens = createSurfaceLifecycleTokens()
  const first = tokens.next()
  expect(tokens.isActive(first)).toBe(true)

  const second = tokens.next()
  expect(tokens.isActive(first)).toBe(false)
  expect(tokens.isActive(second)).toBe(true)

  tokens.invalidate()
  expect(tokens.isActive(tokens.current())).toBe(false)
  expect(tokens.isActive(second)).toBe(false)
  expect(tokens.next()).toBeGreaterThan(second)
  expect(tokens.isActive(tokens.current())).toBe(false)
})
