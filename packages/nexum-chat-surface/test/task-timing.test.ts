import { expect, test } from "bun:test"
import { createTaskTimerController, formatTaskElapsed, isTaskTerminalEvent, mergeChatTaskTiming, taskTimingAfterCancel, taskTimingAsFinalWithStatus, taskTimingFromSummary } from "../src/task-timing.ts"
import { chatTaskDisplayStatusFromEvent } from "../src/runtime-phase.ts"

test("does not treat orchestration recovery as a terminal task event", () => {
  expect(isTaskTerminalEvent("run.settled", { result: "recovery_waiting" })).toBe(false)
  expect(isTaskTerminalEvent("run.settled", { result: "completed" })).toBe(true)
  expect(isTaskTerminalEvent("session.completed")).toBe(true)
})

const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()

const startedAt = "2026-12-10T00:00:00.000Z"

test("ChatSurface formats task elapsed time without fractional seconds", () => {
  expect(formatTaskElapsed(0)).toBe("00:00:00")
  expect(formatTaskElapsed(61_000)).toBe("00:01:01")
  expect(formatTaskElapsed(3_661_000)).toBe("01:01:01")
})

test("ChatSurface keeps the task clock running through waiting and recovery", () => {
  const running = taskTimingFromSummary({ executionID: "execution_001", status: "running", taskStartedAt: startedAt })
  const waiting = taskTimingFromSummary({ executionID: "execution_001", status: "waiting", taskStartedAt: startedAt }, true)

  expect(running).toMatchObject({ executionID: "execution_001", displayStatus: "running" })
  expect(mergeChatTaskTiming(running, waiting, 10, 11)).toMatchObject({
    executionID: "execution_001",
    displayStatus: "recovery",
    taskStartedAt: startedAt,
  })
})

test("ChatSurface freezes timing when recovery cannot continue", () => {
  const status = chatTaskDisplayStatusFromEvent("run.settled", {
    result: "recovery_waiting",
    recovery: "goal_supervisor",
    reason: "verification_incomplete",
    continuationAvailable: false,
  })
  expect(status).toBe("needs_attention")
  const current = taskTimingFromSummary({ executionID: "execution_001", status: "waiting", taskStartedAt: startedAt })
  expect(current ? taskTimingAsFinalWithStatus(current, "needs_attention", "2026-12-10T00:00:12.345Z") : undefined).toMatchObject({
    displayStatus: "needs_attention",
    taskElapsedMs: 12_345,
  })
})

test("ChatSurface freezes the first terminal task result and ignores stale updates", () => {
  const running = taskTimingFromSummary({ executionID: "execution_001", status: "running", taskStartedAt: startedAt })
  const completed = taskTimingFromSummary({
    executionID: "execution_001",
    status: "final",
    taskStartedAt: startedAt,
    taskCompletedAt: "2026-12-10T00:00:12.345Z",
    taskElapsedMs: 12_345,
  })
  const stale = taskTimingFromSummary({ executionID: "execution_001", status: "running", taskStartedAt: startedAt })

  const frozen = mergeChatTaskTiming(running, completed, 10, 11)
  expect(frozen).toMatchObject({ displayStatus: "final", taskElapsedMs: 12_345 })
  expect(mergeChatTaskTiming(frozen, stale, 11, 12)).toBe(frozen)
  expect(mergeChatTaskTiming(frozen, taskTimingFromSummary({ executionID: "execution_000", status: "final", taskStartedAt: startedAt, taskElapsedMs: 1 }), 11, 9)).toBe(frozen)
})

test("ChatSurface freezes a task immediately after cancellation and ignores a late waiting update", () => {
  const running = taskTimingFromSummary({ executionID: "execution_001", status: "running", taskStartedAt: startedAt })
  const cancelled = taskTimingAfterCancel(running, "2026-12-10T00:00:05.000Z")

  expect(cancelled).toMatchObject({ displayStatus: "final", taskCompletedAt: "2026-12-10T00:00:05.000Z", taskElapsedMs: 5_000 })
  expect(mergeChatTaskTiming(cancelled, taskTimingFromSummary({ executionID: "execution_001", status: "waiting", taskStartedAt: startedAt }), 11, 12)).toBe(cancelled)
})

test("ChatSurface resets task timing for a newer execution ID", () => {
  const previous = taskTimingFromSummary({ executionID: "execution_001", status: "final", taskStartedAt: startedAt, taskElapsedMs: 12_345 })
  const next = taskTimingFromSummary({ executionID: "execution_002", status: "running", taskStartedAt: "2026-12-10T00:01:00.000Z" })

  expect(mergeChatTaskTiming(previous, next, 11, 12)).toMatchObject({ executionID: "execution_002", displayStatus: "running" })
})

test("ChatSurface creates only one interval and always clears it", () => {
  const scheduled: Array<() => void> = []
  const cancelled: Array<() => void> = []
  const controller = createTaskTimerController(
    () => undefined,
    (callback) => {
      scheduled.push(callback)
      return callback
    },
    (handle) => cancelled.push(handle),
  )

  controller.start()
  controller.start()
  expect(scheduled).toHaveLength(1)

  controller.stop()
  controller.stop()
  expect(cancelled).toEqual([scheduled[0]])
})

test("ChatSurface exposes a responsive semantic timer above the composer", () => {
  expect(source).toContain('data-task-timer="true"')
  expect(source).toContain('data-task-status={task().displayStatus}')
  expect(styles).toContain(".nexum-chat-task-timer")
  expect(styles).toContain("font-variant-numeric: tabular-nums")
})
