import { expect, test } from "bun:test"
import type { NexumEvent } from "../src/index.ts"
import {
  accumulateReplayedReasoning,
  chatActivityMarker,
  isCompactReasoning,
  projectChatEvent,
  shouldBreakFollowOnWheel,
  shouldShowTailIndicator,
} from "../src/chat-surface.tsx"
import type { ChatItem } from "../src/chat-surface.tsx"

function event(type: NexumEvent["type"], data: Record<string, unknown>, sequence: number, runID = "run_002"): NexumEvent {
  return {
    eventID: `${type}-${sequence}`,
    sessionID: "child_001",
    runID,
    type,
    sequence,
    occurredAt: "2026-12-16T06:20:00.000Z",
    data,
  }
}

test("子代理抽屉中途打开时累积当前进行中 run 的推理回放，而不是从随机半句开始", () => {
  const first = accumulateReplayedReasoning(undefined, event("assistant.reasoning", { content: "Now let me plan.\n" }, 10), 12)
  const second = accumulateReplayedReasoning(first, event("assistant.reasoning", { content: "})\n```\nTo include test" }, 11), 12)
  const third = accumulateReplayedReasoning(second, event("assistant.reasoning", { content: " in vite config." }, 12), 12)

  expect(third?.runID).toBe("run_002")
  expect(third?.content).toBe("Now let me plan.\n})\n```\nTo include test in vite config.")
})

test("子代理抽屉推理回放遇到更早的已完成 run 时重置，不串入上一轮内容", () => {
  const oldRun = accumulateReplayedReasoning(undefined, event("assistant.reasoning", { content: "上一轮推理" }, 8, "run_001"), 12)
  const currentRun = accumulateReplayedReasoning(oldRun, event("assistant.reasoning", { content: "本轮新推理" }, 11, "run_002"), 12)

  expect(currentRun).toMatchObject({ runID: "run_002", content: "本轮新推理" })
})

test("子代理抽屉推理回放在 assistant.text 已产出后失效，避免与落盘历史重复", () => {
  const started = accumulateReplayedReasoning(undefined, event("assistant.reasoning", { content: "已完成的推理" }, 10), 12)
  const concluded = accumulateReplayedReasoning(started, event("assistant.text", { content: "正式回答" }, 11), 12)

  expect(concluded).toBeUndefined()
})

test("思考心跳不生成新的活动标记，避免误增未读数和重置尾行计时", () => {
  const thinking = projectChatEvent([], event("assistant.thinking", { message: "模型正在思考" }, 1))
  const heartbeat = projectChatEvent(thinking, event("assistant.thinking", { message: "模型正在思考" }, 2))
  const reasoning = projectChatEvent(heartbeat, event("assistant.reasoning", { content: "开始推理" }, 3))

  expect(heartbeat[0]).not.toBe(thinking[0])
  expect(chatActivityMarker(heartbeat.at(-1))).toBe(chatActivityMarker(thinking.at(-1)))
  expect(chatActivityMarker(reasoning.at(-1))).not.toBe(chatActivityMarker(thinking.at(-1)))
})

test("列表末尾已有可见的思考卡片时不重复渲染尾行指示器", () => {
  const thinking = projectChatEvent([], event("assistant.thinking", { message: "模型正在思考" }, 1))

  expect(shouldShowTailIndicator(thinking, thinking.at(-1))).toBe(false)
})

test("列表末尾是不可见的推理碎片时仍保留尾行指示器", () => {
  const fragment = projectChatEvent([], event("assistant.reasoning", { content: "短" }, 1))

  expect(shouldShowTailIndicator(fragment, fragment.at(-1))).toBe(true)
})

test("流式推理即使只有少量字符也使用带标题的思考面板，完成后短句才内联展示", () => {
  expect(isCompactReasoning("})\n```\nTo", true)).toBe(false)
  expect(isCompactReasoning("})\n```\nTo", false)).toBe(true)
  expect(isCompactReasoning("这是一段明显超过三十二个字符的完整思考内容，用于确认长文本不会被压缩成单行片段展示", false)).toBe(false)
})

test("只有向上滚动才打断自动跟随，向下滚动不误触暂停", () => {
  expect(shouldBreakFollowOnWheel(-40)).toBe(true)
  expect(shouldBreakFollowOnWheel(40)).toBe(false)
  expect(shouldBreakFollowOnWheel(0)).toBe(false)
})

test("子代理抽屉条目类型保持兼容", () => {
  const items: ChatItem[] = projectChatEvent([], event("assistant.thinking", { message: "模型正在思考" }, 1))
  expect(items[0]?.status).toBe("streaming")
})
