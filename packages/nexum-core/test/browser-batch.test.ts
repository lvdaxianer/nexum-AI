import { expect, test } from "bun:test"
import {
  createNexumBrowserBatchScheduler,
  NEXUM_BROWSER_BATCH_DEFAULTS,
  type NexumBrowserBatchItem,
} from "../src/browser-batch.ts"

type TestItem = NexumBrowserBatchItem<string>

test("Browser Batch 默认策略从单项开始并按顺序扩展到下一项", async () => {
  const clock = createClock()
  const calls: string[] = []
  const scheduler = createNexumBrowserBatchScheduler({ now: clock.now })
  const items = [item("one"), item("two"), item("three")]

  const result = await scheduler.run(items, async (workItem, signal) => {
    calls.push(workItem.input)
    expect(signal).toBeInstanceOf(AbortSignal)
    clock.advance(workItem.input === "one" ? 100 : 200)
    return workItem.input.toUpperCase()
  })

  expect(NEXUM_BROWSER_BATCH_DEFAULTS).toEqual({
    maxBatchItems: 2,
    maxBatchDurationMs: 6000,
    maxActionsPerBatch: 8,
    maxRetries: 1,
  })
  expect(Object.isFrozen(NEXUM_BROWSER_BATCH_DEFAULTS)).toBe(true)
  expect(calls).toEqual(["one", "two", "three"])
  expect(result.status).toBe("completed")
  expect(result.elapsedMs).toBe(500)
  expect(result.items).toEqual([
    { id: "one", status: "completed", elapsedMs: 100, attempts: 1, result: "ONE" },
    { id: "two", status: "completed", elapsedMs: 200, attempts: 1, result: "TWO" },
    { id: "three", status: "completed", elapsedMs: 200, attempts: 1, result: "THREE" },
  ])
})

test("Browser Batch 在当前项耗尽时间预算后从新批次继续执行", async () => {
  const clock = createClock()
  const scheduler = createNexumBrowserBatchScheduler({ maxBatchItems: 3, maxBatchDurationMs: 100, now: clock.now })

  const result = await scheduler.run([item("slow"), item("next"), item("third")], async (workItem) => {
    clock.advance(100)
    return `${workItem.input}:${clock.reads()}`
  })

  expect(result.items).toEqual([
    { id: "slow", status: "completed", elapsedMs: 100, attempts: 1, result: "slow:3" },
    { id: "next", status: "completed", elapsedMs: 100, attempts: 1, result: "next:7" },
    { id: "third", status: "completed", elapsedMs: 100, attempts: 1, result: "third:11" },
  ])
})

test("Browser Batch 按 actionCount 限制批次动作预算", async () => {
  const clock = createClock()
  const scheduler = createNexumBrowserBatchScheduler({ maxActionsPerBatch: 3, now: clock.now })
  const calls: string[] = []

  const result = await scheduler.run([
    item("first", 2),
    item("second", 2),
    item("third", 2),
  ], async (workItem) => {
    calls.push(`${workItem.input}:${clock.reads()}`)
    return workItem.input
  })

  expect(calls).toEqual(["first:3", "second:7", "third:11"])
  expect(result.items.every((item) => item.status === "completed")).toBe(true)
})

test("Browser Batch 单项超过动作预算时失败且不产生 pending", async () => {
  const clock = createClock()
  const calls: string[] = []
  const scheduler = createNexumBrowserBatchScheduler({ maxActionsPerBatch: 2, maxErrorMessageLength: 4, now: clock.now })

  const result = await scheduler.run([item("too-many", 3), item("next")], async (workItem) => {
    calls.push(workItem.input)
    return workItem.input
  })

  expect(calls).toEqual(["next"])
  expect(result.items).toEqual([
    { id: "too-many", status: "failed", elapsedMs: 0, attempts: 0, error: "Brow" },
    { id: "next", status: "completed", elapsedMs: 0, attempts: 1, result: "next" },
  ])
})

test("Browser Batch 跨两个批次后仍完成全部输入", async () => {
  const scheduler = createNexumBrowserBatchScheduler({ maxBatchItems: 2 })
  const calls: string[] = []

  const result = await scheduler.run([item("one"), item("two"), item("three"), item("four")], async (workItem) => {
    calls.push(workItem.input)
    return workItem.input
  })

  expect(calls).toEqual(["one", "two", "three", "four"])
  expect(result.status).toBe("completed")
  expect(result.items.every((item) => item.status === "completed")).toBe(true)
})

test("Browser Batch 在 retry 中收到外部 signal 中止后保留后续 pending", async () => {
  const clock = createClock()
  const controller = new AbortController()
  const scheduler = createNexumBrowserBatchScheduler({ maxBatchItems: 2, now: clock.now })
  let attempts = 0

  const result = await scheduler.run([item("first"), item("second")], async (workItem, signal) => {
    expect(signal).toBe(controller.signal)
    if (workItem.input === "first" && attempts++ === 0) {
      controller.abort()
      throw new Error("cancelled")
    }
    return workItem.input
  }, controller.signal)

  expect(result.items).toEqual([
    { id: "first", status: "failed", elapsedMs: 0, attempts: 1, error: "cancelled" },
    { id: "second", status: "pending", elapsedMs: 0, attempts: 0 },
  ])
})

test("Browser Batch 只重试失败项并保留每项的尝试次数", async () => {
  const clock = createClock()
  const scheduler = createNexumBrowserBatchScheduler({ maxBatchItems: 3, now: clock.now })
  const calls: string[] = []
  let firstAttempts = 0

  const result = await scheduler.run([item("retry"), item("success")], async (workItem) => {
    calls.push(workItem.input)
    clock.advance(1)
    if (workItem.input === "retry" && firstAttempts++ === 0) throw new Error("temporary")
    return workItem.input
  })

  expect(calls).toEqual(["retry", "retry", "success"])
  expect(result.items).toEqual([
    { id: "retry", status: "completed", elapsedMs: 2, attempts: 2, result: "retry" },
    { id: "success", status: "completed", elapsedMs: 1, attempts: 1, result: "success" },
  ])
  expect(result.status).toBe("completed")
})

test("Browser Batch retry 不重复计入 action admission cost", async () => {
  const clock = createClock()
  const scheduler = createNexumBrowserBatchScheduler({ maxActionsPerBatch: 3, now: clock.now })
  const calls: string[] = []
  let attempts = 0

  const result = await scheduler.run([item("retry", 2), item("next", 1)], async (workItem) => {
    calls.push(`${workItem.input}:${clock.reads()}`)
    if (workItem.input === "retry" && attempts++ === 0) throw new Error("temporary")
    return workItem.input
  })

  expect(calls).toEqual(["retry:3", "retry:5", "next:8"])
  expect(result.items).toEqual([
    { id: "retry", status: "completed", elapsedMs: 0, attempts: 2, result: "retry" },
    { id: "next", status: "completed", elapsedMs: 0, attempts: 1, result: "next" },
  ])
})

test("Browser Batch 截断失败消息并汇总为 partial 或 failed", async () => {
  const clock = createClock()
  const scheduler = createNexumBrowserBatchScheduler({ maxErrorMessageLength: 12, now: clock.now })
  const longError = "x".repeat(40)
  const partial = await scheduler.run([item("bad"), item("good")], async (workItem) => {
    if (workItem.input === "bad") throw new Error(longError)
    return workItem.input
  })
  const failed = await scheduler.run([item("bad")], async () => {
    throw new Error("failed")
  })

  expect(partial.status).toBe("partial")
  expect(partial.items[0]).toEqual({ id: "bad", status: "failed", elapsedMs: 0, attempts: 2, error: longError.slice(0, 12) })
  expect(partial.items[1]?.status).toBe("completed")
  expect(partial.items.every((item) => item.status !== "pending")).toBe(true)
  expect(failed.status).toBe("failed")
})

test("Browser Batch 尊重 shouldRetry 并避免不可重试错误的副作用", async () => {
  const scheduler = createNexumBrowserBatchScheduler({ shouldRetry: () => false, now: () => 0 })
  let calls = 0

  const result = await scheduler.run([item("non-retryable")], async () => {
    calls += 1
    throw new Error("permanent")
  })

  expect(calls).toBe(1)
  expect(result.items[0]).toEqual({ id: "non-retryable", status: "failed", elapsedMs: 0, attempts: 1, error: "permanent" })
})

test("Browser Batch 的回拨时钟不会降低整体 elapsedMs", async () => {
  const readings = [100, 100, 100, 160, 90]
  const scheduler = createNexumBrowserBatchScheduler({ now: () => readings.shift() ?? 90 })

  const result = await scheduler.run([item("one")], async () => "one")

  expect(result.items[0]?.elapsedMs).toBe(60)
  expect(result.elapsedMs).toBe(60)
})

function item(input: string, actionCount = 1): TestItem {
  return { id: input, input, actionCount }
}

function createClock() {
  let current = 0
  let reads = 0
  return {
    now: () => {
      reads += 1
      return current
    },
    advance: (amount: number) => { current += amount },
    reads: () => reads,
  }
}
