import { expect, test } from "bun:test"
import { chatPluginModelItemID, readChatPluginModelEvent } from "../src/index.ts"
import type { NexumEvent } from "../src/index.ts"
import type { ChatSubagentCatalogItem } from "../src/index.ts"
import { composeChatPrompt, createFrameBatch, appendSubagentActivityLog, historyItemsFromMessages, mergeHistoryItems, mergePendingChatItems, mergeSubagentCatalog, orderChatItems, projectChatEvent, projectSubagentActivityEntry, projectSubagentEvent, rebaseSkillReferences, retainVisibleSubagents, turnStartIDs } from "../src/chat-surface.tsx"
import type { ChatItem } from "../src/chat-surface.tsx"
import type { ChatStateSnapshot } from "../src/index.ts"

test("ChatSurface projects canonical history into user, assistant, reasoning and tool items", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: "请检查项目" } },
    {
      index: 2,
      message: {
        role: "assistant",
        reasoningContent: "先读取项目状态",
        content: "我开始检查。",
        toolCalls: [{ id: "tool_001", name: "shell", input: { command: "pwd" } }],
      },
    },
    { index: 3, message: { role: "tool", toolCallID: "tool_001", content: " /workspace/project " } },
    { index: 4, message: { role: "tool", toolCallID: "tool_002", content: '{"childSessionID":"child_1","status":"started"}' } },
  ])

  expect(items.map((item) => [item.kind, item.content])).toEqual([
    ["user", "请检查项目"],
    ["reasoning", "先读取项目状态"],
    ["assistant", "我开始检查。"],
    ["execution", ""],
    ["execution", "/workspace/project"],
    // JSON 报文不铺原始内容，行内只给体积标签，细节留在「查看详情」
    ["execution", "JSON · 47 B"],
  ])
})

test("ChatSurface projects reversed history by canonical message index", () => {
  const items = historyItemsFromMessages([
    { index: 5, message: { role: "assistant", content: "最新回答" } },
    { index: 4, message: { role: "user", content: "最新问题" } },
    { index: 3, message: { role: "tool", toolCallID: "tool_001", content: "工具结果" } },
    { index: 2, message: { role: "assistant", content: "第一条回答" } },
    { index: 1, message: { role: "user", content: "第一条问题" } },
  ])

  expect(items.map((item) => item.id)).toEqual([
    "history:user:1",
    "history:assistant:2",
    "history:tool-result:3:tool_001",
    "history:user:4",
    "history:assistant:5",
  ])
  expect(items[2]).toMatchObject({ runID: "history:2", content: "工具结果" })
})

test("ChatSurface renders runtime settlement as a status item instead of a user bubble", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", source: "runtime", sourceID: "runtime:subagent-settlement:r1", content: "子代理已完成" } },
  ])

  expect(items[0]).toMatchObject({ kind: "status", title: "子代理结算", content: "子代理已完成", markdown: true })
})

test("ChatSurface batches same-frame updates in arrival order", () => {
  const callbacks = new Map<number, () => void>()
  let nextID = 0
  const flushed: string[][] = []
  const batch = createFrameBatch<string>((items) => flushed.push([...items]), (callback) => {
    const id = nextID++
    callbacks.set(id, callback)
    return () => callbacks.delete(id)
  })

  batch.push("first")
  batch.push("second")

  expect(flushed).toEqual([])
  callbacks.get(0)?.()
  expect(flushed).toEqual([["first", "second"]])
})

test("ChatSurface clears queued frame updates before Session teardown", () => {
  const callbacks = new Map<number, () => void>()
  let nextID = 0
  const flushed: string[][] = []
  const batch = createFrameBatch<string>((items) => flushed.push([...items]), (callback) => {
    const id = nextID++
    callbacks.set(id, callback)
    return () => callbacks.delete(id)
  })

  batch.push("stale")
  batch.clear()
  callbacks.get(0)?.()

  expect(flushed).toEqual([])
})

test("ChatSurface falls back to a microtask without requestAnimationFrame", async () => {
  const flushed: string[][] = []
  const batch = createFrameBatch<string>((items) => flushed.push([...items]))

  batch.push("fallback")

  expect(flushed).toEqual([])
  await Promise.resolve()
  expect(flushed).toEqual([["fallback"]])
})

test("ChatSurface coalesces automatic scroll requests in one frame", () => {
  let flushCount = 0
  let flush: (() => void) | undefined
  const batch = createFrameBatch(() => {
    flushCount += 1
  }, (callback) => {
    flush = callback
    return () => {
      flush = undefined
    }
  })

  batch.push(undefined)
  batch.push(undefined)

  expect(flushCount).toBe(0)
  flush?.()
  expect(flushCount).toBe(1)
})

test("ChatSurface does not highlight a literal @skill without structured metadata", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: "这里的 @known-skill 只是说明文字", skills: [] } },
  ])

  expect(items[0]?.skillIDs).toEqual([])
})

test("ChatSurface keeps selected Skill metadata aligned with edits before the mention", () => {
  const reference = { id: "known-skill", name: "Known Skill", mention: { start: 3, end: 15, text: "@known-skill" } }

  expect(rebaseSkillReferences("请用 @known-skill", "请马上用 @known-skill", [reference])).toEqual([
    { ...reference, mention: { start: 5, end: 17, text: "@known-skill" } },
  ])
  expect(rebaseSkillReferences("请用 @known-skill", "请用 @known", [reference])).toEqual([])
})

test("ChatSurface keeps the question visible and summarizes the uploaded file in history", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: composeChatPrompt("请总结重点", { name: "README.md", text: "# 标题\n长文件正文" }) } },
  ])

  expect(items[0]).toMatchObject({ kind: "user", content: "请总结重点", attachmentName: "README.md" })
})

test("ChatSurface summarizes image attachments from canonical history without rendering Base64", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: "请描述图片", attachments: [{ name: "diagram.png", mime: "image/png", kind: "image", status: "parsed" }] } },
  ])

  expect(items[0]).toMatchObject({ kind: "user", content: "请描述图片", attachmentName: "diagram.png", attachmentMessageIndex: 1 })
  expect(items[0]?.content).not.toContain("c2Vuc2l0aXZl")
})

test("ChatSurface keeps all attachment summaries in their original order", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: "比较这些文件", attachments: [
      { name: "first.png", mime: "image/png", kind: "image", status: "parsed" },
      { name: "second.bin", mime: "application/octet-stream", kind: "document", status: "parsed" },
      { name: "third.pdf", mime: "application/pdf", kind: "document", status: "parsed" },
    ] } },
  ])

  expect(items[0]?.attachmentViews).toEqual([
    { name: "first.png", messageIndex: 1, attachmentIndex: 0 },
    { name: "second.bin" },
    { name: "third.pdf" },
  ])
})

test("ChatSurface can replay the previous file-context format", () => {
  const items = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: "请总结重点\n\n【文件：README.md】\n# 标题\n正文\n【文件结束】" } },
  ])

  expect(items[0]).toMatchObject({ kind: "user", content: "请总结重点", attachmentName: "README.md" })
})

test("ChatSurface merges pending state without removing an existing user message", () => {
  const current = [{ id: "user:001", kind: "user", title: "你", content: "刚发送的问题", status: "completed", localTime: "当前" }] satisfies ChatItem[]
  const state = {
    session: { id: "session_001", name: "测试", directory: "/tmp/nexum", status: "idle", mode: "build", createdAt: "2026-11-26T00:00:00.000Z", updatedAt: "2026-11-26T00:00:00.000Z" },
    canContinue: false,
    canCancel: false,
    pendingPermissions: [{ id: "permission_001", sessionID: "session_001", action: "read", resource: "README.md" }],
    pendingQuestions: [],
    lastSequence: 0,
  } satisfies ChatStateSnapshot

  expect(mergePendingChatItems(current, state)).toMatchObject([
    { id: "user:001", content: "刚发送的问题" },
    { id: "permission:permission_001", status: "waiting" },
  ])
})

test("ChatSurface stamps snapshot-restored pending items so later events sort after them", () => {
  const state = {
    session: { id: "session_001", name: "测试", directory: "/tmp/nexum", status: "idle", mode: "build", createdAt: "2026-11-26T00:00:00.000Z", updatedAt: "2026-11-26T00:00:00.000Z" },
    canContinue: false,
    canCancel: false,
    pendingPermissions: [{ id: "permission_001", sessionID: "session_001", action: "shell", resource: "bun test" }],
    pendingQuestions: [],
    lastSequence: 0,
  } satisfies ChatStateSnapshot

  const merged = mergePendingChatItems([], state)
  // 无 at 会被 orderChatItems 排到最后，导致运行结束后批准的权限卡片出现在运行完成标记之后
  expect(typeof merged[0]?.at).toBe("number")

  const settleAt = (merged[0]?.at ?? 0) + 1000
  const settled = projectChatEvent(merged as ChatItem[], event("run.settled", { result: "completed" }, 9, new Date(settleAt).toISOString()))
  expect(orderChatItems(settled).map((item) => item.id)).toEqual(["permission:permission_001", "run:run_001:terminal"])

  // 重复合并保持首次排序时间戳稳定
  expect(mergePendingChatItems(merged, state)[0]?.at).toBe(merged[0]?.at)
})

test("ChatSurface reconciles the optimistic user message with history without duplicating it", () => {
  const prompt = composeChatPrompt("能告诉我文件内容吗", { name: "notes.md", text: "正文" })
  const current = [
    { id: "user:optimistic", kind: "user", title: "你", content: "能告诉我文件内容吗", attachmentName: "notes.md", sourceContent: prompt, status: "completed", localTime: "当前" },
    { id: "thinking:session_001", kind: "status", title: "Agent 思考", content: "模型正在思考", status: "streaming", localTime: "当前" },
  ] satisfies ChatItem[]
  const incoming = historyItemsFromMessages([{ index: 0, message: { role: "user", content: prompt } }])

  const merged = mergeHistoryItems(current, incoming)

  expect(merged).toHaveLength(2)
  expect(merged.filter((item) => item.kind === "user")).toHaveLength(1)
  expect(merged[0]).toMatchObject({ id: "user:optimistic", content: "能告诉我文件内容吗", attachmentName: "notes.md" })
})

test("ChatSurface keeps an optimistic attachment prompt before terminal history", () => {
  const prompt = composeChatPrompt("这个文件中包含啥内容呢", { name: "指标目录.xlsx", text: "表格正文" })
  const current = [
    {
      id: "user:optimistic",
      kind: "user",
      title: "你",
      content: "这个文件中包含啥内容呢",
      sourceContent: prompt,
      attachmentName: "指标目录.xlsx",
      attachmentViews: [{ name: "指标目录.xlsx" }],
      status: "completed",
      localTime: "当前",
      at: Date.now(),
    },
  ] satisfies ChatItem[]
  const incoming = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: prompt, attachments: [{ name: "指标目录.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "document", status: "parsed" }] } },
    { index: 2, message: { role: "assistant", content: "文件包含数据目录和字段说明", toolCalls: [{ id: "tool_001", name: "attachment_read", input: {} }] } },
    { index: 3, message: { role: "tool", toolCallID: "tool_001", content: "已读取指标目录.xlsx" } },
  ])

  const merged = mergeHistoryItems(current, incoming)

  expect(orderChatItems(merged).map((item) => item.id)).toEqual([
    "user:optimistic",
    "history:assistant:2",
    "history:tool-call:2:tool_001",
    "history:tool-result:3:tool_001",
  ])
  expect(merged.find((item) => item.id === "user:optimistic")).toMatchObject({
    attachmentName: "指标目录.xlsx",
    attachmentViews: [{ name: "指标目录.xlsx" }],
    historyIndex: 1,
  })
})

test("ChatSurface does not drop an older identical question while prepending history", () => {
  const current = [{ id: "history:user:2", kind: "user", title: "你", content: "重复问题", sourceContent: "重复问题", status: "completed", localTime: "历史" }] satisfies ChatItem[]
  const incoming = historyItemsFromMessages([{ index: 1, message: { role: "user", content: "重复问题" } }])

  expect(mergeHistoryItems(current, incoming).map((item) => item.id)).toEqual(["history:user:1", "history:user:2"])
})

test("ChatSurface reconciles live assistant and tool items with terminal history", () => {
  const live = [
    event("assistant.text", { content: "文件内容已读取" }, 1),
    event("tool.request", { toolCallID: "tool_001", toolName: "attachment_read" }, 2),
    event("tool.result", { toolCallID: "tool_001", toolName: "attachment_read", ok: true, output: "文件内容已读取" }, 3),
  ].reduce<ChatItem[]>((items, current) => projectChatEvent(items, current), [])
  const history = historyItemsFromMessages([
    { index: 1, message: { role: "user", content: "请读取附件" } },
    { index: 2, message: { role: "assistant", content: "文件内容已读取", toolCalls: [{ id: "tool_001", name: "attachment_read", input: {} }] } },
    { index: 3, message: { role: "tool", toolCallID: "tool_001", content: "文件内容已读取" } },
  ])

  const merged = mergeHistoryItems(live, history)

  expect(merged.filter((item) => item.kind === "assistant")).toHaveLength(1)
  expect(merged.filter((item) => item.kind === "execution")).toHaveLength(2)
  expect(merged.map((item) => item.id)).toEqual([
    "history:user:1",
    "history:assistant:2",
    "history:tool-call:2:tool_001",
    "history:tool-result:3:tool_001",
  ])
})

test("ChatSurface keeps uncovered live process items between user prompt and final history reply", () => {
  const base = Date.parse("2026-12-26T03:00:00.000Z")
  const at = (seconds: number) => new Date(base + seconds * 1000).toISOString()
  const prompt = "列出下载目录文件"
  const liveEvents = [
    event("model.attempt", { attempt: 1 }, 1, at(1)),
    event("plugin.model.started", { pluginID: "requirement-orchestration", invocationID: "inv_1", purpose: "分析需求" }, 2, at(2)),
    event("plugin.model.reasoning", { pluginID: "requirement-orchestration", invocationID: "inv_1", delta: "插件推理内容" }, 3, at(3)),
    ...[4, 5, 6, 7].map((seq) => event("permission.requested", { requestID: `p${seq - 3}`, action: "external_directory", resource: "/Downloads", reason: "读取目录" }, seq, at(seq))),
    event("tool.request", { toolCallID: "tool_001", toolName: "shell" }, 8, at(8)),
    event("tool.result", { toolCallID: "tool_001", toolName: "shell", ok: true, output: "文件列表" }, 9, at(9)),
    event("assistant.text", { content: "最终清单与备注" }, 10, at(50)),
  ]
  const live = liveEvents
    .reduce<ChatItem[]>((items, current) => projectChatEvent(items, current), [{ id: "user:opt", kind: "user", title: "你", content: prompt, sourceContent: prompt, status: "completed", localTime: "12:00", at: base }])
    .map((item) => item.id.startsWith("permission:") ? { ...item, status: "completed" as const, content: "已完成" } : item)
  const history = historyItemsFromMessages([
    { index: 11, message: { role: "user", content: prompt } },
    { index: 12, message: { role: "assistant", toolCalls: [{ id: "tool_001", name: "shell", input: { command: "ls" } }] } },
    { index: 13, message: { role: "tool", toolCallID: "tool_001", content: "文件列表" } },
    { index: 14, message: { role: "assistant", content: "最终清单与备注" } },
  ])

  const merged = mergeHistoryItems(live, history)
  const orderedIDs = orderChatItems(merged).map((item) => item.id)
  expect(orderedIDs).toEqual([
    "user:opt",
    "model.attempt:run_001",
    chatPluginModelItemID("inv_1"),
    "permission:p1",
    "permission:p2",
    "permission:p3",
    "permission:p4",
    "history:tool-call:12:tool_001",
    "history:tool-result:13:tool_001",
    "history:assistant:14",
  ])
  expect([...turnStartIDs(orderChatItems(merged))]).toEqual(["model.attempt:run_001", "history:assistant:14"])

  const mergedAgain = mergeHistoryItems(merged, history)
  expect(orderChatItems(mergedAgain).map((item) => item.id)).toEqual(orderedIDs)
  const withOlderPage = mergeHistoryItems(merged, historyItemsFromMessages([
    { index: 9, message: { role: "user", content: "更早的问题" } },
    { index: 10, message: { role: "assistant", content: "更早的回答" } },
  ]))
  expect(orderChatItems(withOlderPage).map((item) => item.id)).toEqual([
    "history:user:9",
    "history:assistant:10",
    ...orderedIDs,
  ])
})

test("ChatSurface anchors uncovered live items after canonical user message without optimistic prompt", () => {
  const base = Date.parse("2026-12-26T03:00:00.000Z")
  const at = (seconds: number) => new Date(base + seconds * 1000).toISOString()
  const live = [
    event("model.attempt", { attempt: 1 }, 1, at(1)),
    event("permission.requested", { requestID: "p1", action: "external_directory", resource: "/Downloads" }, 2, at(2)),
    event("assistant.text", { content: "最终回答" }, 3, at(10)),
  ].reduce<ChatItem[]>((items, current) => projectChatEvent(items, current), [])
  const history = historyItemsFromMessages([
    { index: 11, message: { role: "user", content: "问题" } },
    { index: 12, message: { role: "assistant", content: "最终回答" } },
  ])

  const merged = mergeHistoryItems(live, history)
  expect(merged.map((item) => item.id)).toEqual(["history:user:11", "model.attempt:run_001", "permission:p1", "history:assistant:12"])
})

test("ChatSurface merges streaming assistant text and renders permission/question events", () => {
  const first = projectChatEvent([], event("assistant.text", { content: "你好" }, 1))
  const second = projectChatEvent(first, event("assistant.text", { content: "，世界" }, 2))
  const withPermission = projectChatEvent(
    second,
    event("permission.requested", { requestID: "permission_001", action: "shell", resource: "pwd", reason: "需要检查目录" }, 3),
  )
  const withQuestion = projectChatEvent(
    withPermission,
    event("question.request", {
      requestID: "question_001",
      questions: [{ header: "确认", question: "继续吗？", options: [{ label: "是", description: "继续" }] }],
    }, 4),
  )

  expect(second.find((item) => item.kind === "assistant")?.content).toBe("你好，世界")
  expect(withPermission.find((item) => item.id === "permission:permission_001")?.status).toBe("waiting")
  expect(withQuestion.find((item) => item.id === "question:question_001")?.status).toBe("waiting")
})

test("ChatSurface records reasoning timing across the streaming lifecycle", () => {
  const started = projectChatEvent([], event("assistant.reasoning", { content: "先想" }, 1, "2026-11-24T00:00:00.000Z"))
  const appended = projectChatEvent(started, event("assistant.reasoning", { content: "，再做" }, 2, "2026-11-24T00:00:05.000Z"))
  const closed = projectChatEvent(appended, event("assistant.text", { content: "结果" }, 3, "2026-11-24T00:00:12.000Z"))

  const reasoning = closed.find((item) => item.kind === "reasoning")
  expect(reasoning?.content).toBe("先想，再做")
  expect(reasoning?.status).toBe("completed")
  expect(reasoning?.startedAt).toBe("2026-11-24T00:00:00.000Z")
  expect(reasoning?.elapsedMs).toBe(12_000)
})

test("ChatSurface renders plugin model reasoning as the exact plugin stream", () => {
  const started = projectChatEvent([], event("plugin.model.started", {
    pluginID: "requirement-orchestration",
    invocationID: "invocation_001",
    purpose: "分析需求并决定是否拆分子任务",
  }, 1))
  const first = projectChatEvent(started, event("plugin.model.reasoning", {
    pluginID: "requirement-orchestration",
    invocationID: "invocation_001",
    delta: "先识别需求中的独立边界。",
  }, 2))
  const second = projectChatEvent(first, event("plugin.model.reasoning", {
    pluginID: "requirement-orchestration",
    invocationID: "invocation_001",
    delta: "再判断任务之间是否可以并行。",
  }, 3))

  expect(second).toHaveLength(1)
  expect(second[0]).toMatchObject({
    kind: "reasoning",
    pluginID: "requirement-orchestration",
    pluginInvocationID: "invocation_001",
    content: "先识别需求中的独立边界。再判断任务之间是否可以并行。",
    eventType: "plugin.model.reasoning",
    status: "streaming",
  })
  expect(second[0]?.title).toContain("requirement-orchestration")
})

test("ChatSurface frontend protocol accepts plugin metadata once and rejects malformed events", () => {
  const valid = readChatPluginModelEvent(event("plugin.model.reasoning", {
    pluginID: "planner",
    invocationID: "invocation_001",
    delta: "原始推理",
  }, 1))
  expect(valid?.data).toMatchObject({ pluginID: "planner", invocationID: "invocation_001", delta: "原始推理" })
  expect(readChatPluginModelEvent(event("plugin.model.reasoning", { pluginID: "planner" }, 2))).toBeUndefined()
})

test("ChatSurface closes only the matching plugin reasoning stream", () => {
  const first = projectChatEvent([], event("plugin.model.reasoning", {
    pluginID: "planner",
    invocationID: "invocation_001",
    delta: "规划中……",
  }, 1))
  const second = projectChatEvent(first, event("plugin.model.reasoning", {
    pluginID: "planner",
    invocationID: "invocation_002",
    delta: "校验中……",
  }, 2))
  const completed = projectChatEvent(second, event("plugin.model.completed", {
    pluginID: "planner",
    invocationID: "invocation_001",
  }, 3))

  expect(completed.find((item) => item.pluginInvocationID === "invocation_001")).toMatchObject({ status: "completed" })
  expect(completed.find((item) => item.pluginInvocationID === "invocation_002")).toMatchObject({ status: "streaming" })
})

test("ChatSurface settles plugin reasoning without fabricating unavailable content", () => {
  const streamed = projectChatEvent([], event("plugin.model.reasoning", {
    pluginID: "planner",
    invocationID: "invocation_001",
    delta: "收到需求，开始分析。",
  }, 1))
  const unavailable = projectChatEvent(streamed, event("plugin.model.reasoning.unavailable", {
    pluginID: "planner",
    invocationID: "invocation_001",
    reason: "provider_suppressed",
  }, 2))
  expect(unavailable[0]).toMatchObject({ content: "收到需求，开始分析。", status: "completed" })

  const settled = projectChatEvent(unavailable, event("run.settled", { result: "completed" }, 3))
  expect(settled[0]).toMatchObject({ status: "completed" })
})

test("ChatSurface settles streamed items when a run completes", () => {
  const attempted = projectChatEvent([], event("model.attempt", { attempt: 1, maxRetries: 0 }, 1))
  const streamed = projectChatEvent(attempted, event("assistant.text", { content: "完成" }, 2))
  const withSubagent = projectChatEvent(streamed, event("subagent.started", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "scanner",
    mode: "continuable",
    taskPreview: "扫描工作目录",
  }, 3))
  const settled = projectChatEvent(withSubagent, event("run.settled", { result: "completed" }, 4))

  expect(settled.find((item) => item.id === "model.attempt:run_001")?.status).toBe("completed")
  expect(settled.find((item) => item.kind === "assistant")?.status).toBe("completed")
  expect(settled.some((item) => item.status === "running" || item.status === "streaming")).toBe(false)
  expect(settled.some((item) => item.kind === "subagent")).toBe(false)
})

test("ChatSurface settles model items while a run waits for goal recovery", () => {
  const attempted = projectChatEvent([], event("model.attempt", { attempt: 1, maxRetries: 2 }, 1))
  const reasoning = projectChatEvent(attempted, event("assistant.reasoning", { content: "检查子任务" }, 2))
  const streamed = projectChatEvent(reasoning, event("assistant.text", { content: "阶段性结果" }, 3))
  const waiting = projectChatEvent(streamed, event("run.settled", { result: "recovery_waiting", recovery: "orchestration_waiting", reason: "required_children_active" }, 4))

  expect(waiting.find((item) => item.id === "model.attempt:run_001")?.status).toBe("waiting")
  expect(waiting.find((item) => item.kind === "reasoning")?.status).toBe("waiting")
  expect(waiting.find((item) => item.kind === "assistant")?.status).toBe("waiting")
  expect(waiting.some((item) => item.status === "running" || item.status === "streaming")).toBe(false)
})

test("ChatSurface shows the typed terminal error and recovery action", () => {
  const items = projectChatEvent([], event("run.settled", {
    result: "failed",
    error: {
      code: "NEXUM_MCP_AUTH_FAILED",
      type: "authentication",
      message: "MCP 认证失败，请检查凭据",
      recoveryAction: "reauthenticate",
      traceId: "trace_mcp_001",
    },
  }, 1))

  expect(items[0]?.content).toContain("authentication")
  expect(items[0]?.content).toContain("NEXUM_MCP_AUTH_FAILED")
  expect(items[0]?.content).toContain("reauthenticate")
  expect(items[0]?.content).toContain("trace_mcp_001")
})

test("ChatSurface does not duplicate a replayed Session terminal event", () => {
  const terminal = event("session.completed", {}, 4)
  const once = projectChatEvent([], terminal)
  const twice = projectChatEvent(once, terminal)

  expect(once).toHaveLength(1)
  expect(twice).toHaveLength(1)
  expect(twice[0]).toMatchObject({ id: "run:run_001:terminal", status: "completed" })
})

test("ChatSurface deduplicates run and Session terminal events in either order", () => {
  const runSettled = projectChatEvent([], event("run.settled", { result: "completed" }, 1))
  const completedAfterRun = projectChatEvent(runSettled, event("session.completed", {}, 2))
  const sessionCompleted = projectChatEvent([], event("session.completed", {}, 3))
  const settledAfterSession = projectChatEvent(sessionCompleted, event("run.settled", { result: "completed" }, 4))

  expect(completedAfterRun.filter((item) => item.id === "run:run_001:terminal")).toHaveLength(1)
  expect(settledAfterSession.filter((item) => item.id === "run:run_001:terminal")).toHaveLength(1)
  expect(completedAfterRun.filter((item) => item.kind === "status")).toHaveLength(1)
  expect(settledAfterSession.filter((item) => item.kind === "status")).toHaveLength(1)
})

test.each([
  ["failed", "session.failed", "failed"],
  ["cancelled", "session.cancelled", "cancelled"],
] as const)("ChatSurface preserves the %s terminal result without duplication", (result, sessionEvent, status) => {
  const settled = projectChatEvent([], event("run.settled", { result }, 1))
  const terminal = projectChatEvent(settled, event(sessionEvent, {}, 2))

  expect(terminal).toHaveLength(1)
  expect(terminal[0]).toMatchObject({ id: "run:run_001:terminal", status })
})

test("ChatSurface keeps terminal items for different runs distinct", () => {
  const first = projectChatEvent([], event("run.settled", { result: "completed" }, 1, undefined, "run_001"))
  const second = projectChatEvent(first, event("session.completed", {}, 2, undefined, "run_002"))

  expect(second.filter((item) => item.kind === "status").map((item) => item.id)).toEqual([
    "run:run_001:terminal",
    "run:run_002:terminal",
  ])
})

test("ChatSurface removes the optimistic thinking placeholder when a run completes", () => {
  const thinking = [{ id: "thinking:session_001:optimistic", kind: "status", title: "Agent 思考", content: "模型正在处理", thinking: true, status: "running", localTime: "当前" }] satisfies ChatItem[]
  const settled = projectChatEvent(thinking, event("run.settled", { result: "completed" }, 3))

  expect(settled.some((item) => item.thinking)).toBe(false)
})

test.each([
  ["failed", "failed"],
  ["cancelled", "cancelled"],
] as const)("ChatSurface settles streamed items when a run is %s", (result, expectedStatus) => {
  const attempted = projectChatEvent([], event("model.attempt", { attempt: 1, maxRetries: 0 }, 1))
  const streamed = projectChatEvent(attempted, event("assistant.text", { content: "中断前输出" }, 2))
  const settled = projectChatEvent(streamed, event("run.settled", { result }, 3))

  expect(settled.find((item) => item.id === "model.attempt:run_001")?.status).toBe(expectedStatus)
  expect(settled.find((item) => item.kind === "assistant")?.status).toBe(expectedStatus)
})

test("ChatSurface keeps a running tool above later thinking heartbeats", () => {
  const tool = projectChatEvent([], event("tool.request", { toolCallID: "tool_001", toolName: "shell" }, 1))
  const heartbeat = projectChatEvent(tool, event("assistant.thinking", { message: "模型正在思考" }, 2))

  expect(heartbeat.find((item) => item.id === "tool:tool_001")?.status).toBe("running")
  expect(heartbeat.some((item) => item.thinking)).toBe(false)
})

test("ChatSurface keeps the thinking status until reasoning content arrives", () => {
  const thinking = projectChatEvent([], event("assistant.thinking", { message: "模型正在思考" }, 1))
  const emptyReasoning = projectChatEvent(thinking, event("assistant.reasoning", {}, 2))

  expect(emptyReasoning).toEqual(thinking)
  expect(emptyReasoning.find((item) => item.thinking)?.thinkingStatus).toContain("若模型提供思考内容")
})

test("ChatSurface updates the optimistic thinking placeholder in place when the first heartbeat arrives", () => {
  const optimistic = [{ id: "thinking:session_001:optimistic", kind: "status", title: "Agent 思考", content: "正在思考", thinking: true, status: "running", localTime: "00:09", at: 1_000 }] satisfies ChatItem[]
  const heartbeat = projectChatEvent(optimistic, event("assistant.thinking", { message: "模型正在思考" }, 1, "2026-11-24T00:00:02.000Z"))

  expect(heartbeat.filter((item) => item.thinking)).toHaveLength(1)
  expect(heartbeat[0]).toMatchObject({
    id: "thinking:session_001:optimistic",
    content: "模型正在思考",
    status: "streaming",
    at: 1_000,
  })
})

test("ChatSurface does not duplicate thinking when a heartbeat follows reasoning", () => {
  const thinking = projectChatEvent([], event("assistant.thinking", { message: "模型正在思考" }, 1))
  const reasoning = projectChatEvent(thinking, event("assistant.reasoning", { content: "先判断问题" }, 2))
  const heartbeat = projectChatEvent(reasoning, event("assistant.thinking", { message: "模型正在思考" }, 3))

  expect(heartbeat.filter((item) => item.kind === "reasoning" || item.thinking)).toHaveLength(1)
  expect(heartbeat.find((item) => item.kind === "reasoning")).toMatchObject({ content: "先判断问题" })
})

test("ChatSurface shows context compaction before the model attempt", () => {
  const started = projectChatEvent([], event("context.compaction.started", { estimatedTokens: 3738 }, 1))
  const attempted = projectChatEvent(started, event("model.attempt", { attempt: 1, maxRetries: 2 }, 2))

  expect(started.find((item) => item.eventType === "context.compaction.started")).toMatchObject({
    kind: "status",
    thinking: true,
    status: "running",
    content: "压缩中",
  })
  expect(attempted.find((item) => item.eventType === "context.compaction.started")?.status).toBe("running")
})

test("ChatSurface replaces optimistic thinking with the compaction status and ignores replay", () => {
  const optimistic = [{
    id: "thinking:session_001:optimistic",
    kind: "status",
    title: "Agent 思考",
    content: "模型正在处理",
    thinking: true,
    status: "running",
    localTime: "当前",
  }] satisfies ChatItem[]
  const started = projectChatEvent(optimistic, event("context.compaction.started", {}, 1))
  const replayed = projectChatEvent(started, event("context.compaction.started", {}, 1))

  expect(started.filter((item) => item.thinking)).toHaveLength(1)
  expect(started.find((item) => item.eventType === "context.compaction.started")).toMatchObject({
    id: "context:run_001",
    content: "压缩中",
    status: "running",
  })
  expect(replayed.filter((item) => item.eventType === "context.compaction.started")).toHaveLength(1)
  expect(replayed.find((item) => item.eventType === "context.compaction.started")).toMatchObject({
    id: "context:run_001",
    content: "压缩中",
    status: "running",
  })
})

test.each([
  ["context.compaction.completed", "completed", "完成"],
  ["context.compaction.failed", "failed", "失败"],
] as const)("ChatSurface settles context compaction as a visible %s row", (eventType, status, content) => {
  const started = projectChatEvent([], event("context.compaction.started", {}, 1))
  const settled = projectChatEvent(started, event(eventType, {}, 2))

  expect(settled.find((item) => item.eventType === eventType)).toMatchObject({ kind: "execution", status, content })
  expect(settled.some((item) => item.thinking)).toBe(false)
})

test("ChatSurface keeps delayed compaction completion before the settled run", () => {
  const started = projectChatEvent([], event("context.compaction.started", {}, 1, "2026-11-24T00:00:01.000Z"))
  const settled = projectChatEvent(started, event("run.settled", { result: "completed" }, 2, "2026-11-24T00:00:03.000Z"))
  const completed = projectChatEvent(settled, event("context.compaction.completed", {}, 3, "2026-11-24T00:00:04.000Z"))

  expect(orderChatItems(completed).map((item) => item.id)).toEqual(["context:run_001", "run:run_001:terminal"])
  expect(completed.find((item) => item.id === "context:run_001")).toMatchObject({ status: "completed", content: "完成" })
})

test("ChatSurface projects a tool timeout with a recovery-oriented message", () => {
  const tool = projectChatEvent([], event("tool.request", { toolCallID: "tool_002", toolName: "shell" }, 1))
  const timedOut = projectChatEvent(tool, event("tool.result", {
    toolCallID: "tool_002",
    toolName: "shell",
    ok: false,
    errorCode: "timeout",
    status: "timeout",
    output: "工具执行超时",
  }, 2))

  expect(timedOut.find((item) => item.id === "tool:tool_002")).toMatchObject({
    status: "failed",
    content: "工具执行超时，可继续运行",
  })
})

test("ChatSurface orders delayed earlier-run events before a newly sent message", () => {
  // 事件流补放上一轮输出期间用户发出了新消息：乐观用户消息先追加，
  // 随后到达的旧运行事件（occurredAt 更早）必须排序落回该消息之前。
  const userMessage: ChatItem = {
    id: "user:1",
    kind: "user",
    title: "用户",
    content: "新问题",
    status: "completed",
    localTime: "11:09",
    at: new Date("2026-11-24T00:09:00.000Z").getTime(),
  }
  const delayedPreviousRun = projectChatEvent(
    [userMessage],
    event("assistant.text", { content: "上一轮回答" }, 40, "2026-11-24T00:01:00.000Z"),
  )
  expect(delayedPreviousRun.find((item) => item.kind === "assistant")?.at).toBe(new Date("2026-11-24T00:01:00.000Z").getTime())
  const ordered = orderChatItems(delayedPreviousRun)
  expect(ordered.map((item) => item.kind)).toEqual(["assistant", "user"])

  // 新运行自身的事件（occurredAt 晚于发送时刻）仍排在新消息之后。
  const newRunEvent = projectChatEvent(
    delayedPreviousRun,
    event("assistant.text", { content: "新回答" }, 50, "2026-11-24T00:09:05.000Z", "run_002"),
  )
  expect(orderChatItems(newRunEvent).map((item) => [item.kind, item.content])).toEqual([
    ["assistant", "上一轮回答"],
    ["user", "新问题"],
    ["assistant", "新回答"],
  ])
})

test("ChatSurface orders history items by canonical message index", () => {
  const items: ChatItem[] = [
    { id: "history:assistant:2", kind: "assistant", title: "Agent", content: "第二条", status: "completed", localTime: "历史", at: 0, historyIndex: 2 },
    { id: "history:user:1", kind: "user", title: "你", content: "第一条", status: "completed", localTime: "历史", at: 0, historyIndex: 1 },
  ]

  expect(orderChatItems(items).map((item) => item.id)).toEqual(["history:user:1", "history:assistant:2"])
})

test("ChatSurface orders same-run items by event sequence before occurredAt", () => {
  const projected = projectChatEvent([], event("assistant.text", { content: "回答" }, 2, "2026-11-24T00:00:02.000Z", "run_001"))
  expect(projected[0]).toMatchObject({ eventSequence: 2, runID: "run_001" })

  const items: ChatItem[] = [
    { id: "tool:tool_001", kind: "execution", title: "工具结果", status: "completed", localTime: "历史", at: 1, runID: "run_001", eventSequence: 3 },
    { id: "assistant:run_001:2", kind: "assistant", title: "Agent", content: "回答", status: "completed", localTime: "历史", at: 2, runID: "run_001", eventSequence: 2 },
  ]

  expect(orderChatItems(items).map((item) => item.id)).toEqual(["assistant:run_001:2", "tool:tool_001"])
})

test("ChatSurface does not render a Session name event as chat content", () => {
  expect(projectChatEvent([], event("session.name.updated", { name: "权限配置整理", updatedAt: "2026-12-02T03:00:00.000Z" }, 1))).toEqual([])
})

test("ChatSurface projects subagent lifecycle into a parent summary without child transcript", () => {
  const started = projectSubagentEvent([], event("subagent.started", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "reviewer",
    mode: "continuable",
    status: "running",
    taskPreview: "检查代码",
    depth: 1,
  }, 2))
  expect(started).toHaveLength(1)
  expect(started[0]).toMatchObject({ childSessionID: "child_001", status: "running", taskPreview: "检查代码" })
  const completed = projectSubagentEvent(started, event("subagent.completed", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "reviewer",
    mode: "continuable",
    status: "completed",
    elapsedMs: 1200,
  }, 3))
  expect(completed[0]).toMatchObject({ status: "completed", elapsedMs: 1200 })
})

test("ChatSurface keeps a newer subagent terminal event over a stale catalog refresh", () => {
  const completed = projectSubagentEvent([], event("subagent.completed", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "researcher",
    mode: "one_shot",
    status: "completed",
  }, 3, "2026-12-06T16:02:08.000Z"))
  const stale = [{ ...completed[0]!, status: "running" as const, updatedAt: "2026-12-06T16:02:07.000Z" }]

  expect(mergeSubagentCatalog(completed, stale)[0]).toMatchObject({ status: "completed" })
})

test("ChatSurface retires completed one-shot subagents from the active catalog", () => {
  const items = [
    { childSessionID: "child_running", mode: "one_shot", status: "running" },
    { childSessionID: "child_done", mode: "one_shot", status: "completed" },
    { childSessionID: "child_followup", mode: "continuable", status: "completed" },
  ] as ChatSubagentCatalogItem[]

  expect(retainVisibleSubagents(items).map((item) => item.childSessionID)).toEqual(["child_running", "child_followup"])
})

test("ChatSurface projects watchdog activity and removes a closed one-shot child", () => {
  const started = projectSubagentEvent([], event("subagent.started", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "researcher",
    mode: "one_shot",
    status: "running",
    depth: 1,
  }, 1))
  const waiting = projectSubagentEvent(started, event("subagent.progress", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "researcher",
    mode: "one_shot",
    status: "running",
    depth: 1,
    activityState: "waiting_response",
    attempt: 4,
    missedAttempts: 4,
  }, 2))
  expect(waiting[0]).toMatchObject({ activityState: "waiting_response", attempt: 4, missedAttempts: 4 })
  const fallback = projectSubagentEvent(waiting, event("subagent.fallback.started", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "researcher",
    mode: "one_shot",
    status: "running",
    depth: 1,
    activityState: "fallback",
    missedAttempts: 10,
  }, 3))
  expect(fallback[0]).toMatchObject({ status: "running", activityState: "fallback", missedAttempts: 10 })
  const closed = projectSubagentEvent(fallback, event("subagent.closed", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "researcher",
    mode: "one_shot",
    status: "closed",
    depth: 1,
    activityState: "closed",
  }, 4))
  expect(closed).toEqual([])
})

test("ChatSurface projects subagent lifecycle into an inline chat receipt", () => {
  const started = projectChatEvent([], event("subagent.started", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "reviewer",
    label: "代码审查",
    mode: "continuable",
    taskPreview: "检查代码",
    depth: 2,
  }, 2))
  expect(started).toHaveLength(1)
  expect(started[0]).toMatchObject({
    id: "subagent:child_001",
    kind: "subagent",
    title: "代码审查",
    content: "检查代码",
    status: "running",
    subagentID: "child_001",
    subagentDepth: 2,
    at: Date.parse("2026-11-24T00:00:00.000Z"),
  })

  const completed = projectChatEvent(started, event("subagent.completed", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "reviewer",
    mode: "continuable",
    elapsedMs: 4200,
  }, 3))
  expect(completed).toHaveLength(1)
  expect(completed[0]).toMatchObject({ id: "subagent:child_001", status: "completed", elapsedMs: 4200, content: "检查代码", title: "代码审查" })

  const resultReady = projectChatEvent(started, event("subagent.result.ready", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    executionID: "execution_001",
    resultID: "result_001",
    status: "completed",
  }, 4))
  expect(resultReady).toHaveLength(1)
  expect(resultReady[0]).toMatchObject({ id: "subagent:child_001", status: "completed", eventType: "subagent.result.ready" })

  const lateHeartbeat = projectChatEvent(resultReady, event("subagent.heartbeat", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "reviewer",
    mode: "continuable",
    activityState: "active",
  }, 5))
  expect(lateHeartbeat[0]).toMatchObject({ id: "subagent:child_001", status: "completed" })

  const closed = projectChatEvent(lateHeartbeat, event("subagent.closed", {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    name: "reviewer",
    mode: "continuable",
    status: "closed",
  }, 6))
  expect(closed).toEqual([])
})

test("ChatSurface ignores malformed subagent events in the chat stream", () => {
  expect(projectChatEvent([], event("subagent.started", { parentSessionID: "session_001", childSessionID: "child_001" }, 2))).toEqual([])
})

test("ChatSurface projects child events into live activity entries", () => {
  const modelAttempt = projectSubagentActivityEntry(event("model.attempt", { attempt: 1 }, 1), "zh-CN")
  expect(modelAttempt).toMatchObject({ kind: "model", title: "模型尝试", body: "第 1 次模型调用" })

  const modelRetry = projectSubagentActivityEntry(event("model.retry", { delayMs: 250 }, 1.5), "zh-CN")
  expect(modelRetry).toMatchObject({ kind: "model", title: "模型重试", body: "调用失败，250ms 后重试" })

  const toolRequest = projectSubagentActivityEntry(event("tool.request", { toolCallID: "tool_1", toolName: "shell" }, 2), "zh-CN")
  expect(toolRequest).toMatchObject({ id: "session_001:2", kind: "tool", title: "工具调用 · shell" })

  const toolOk = projectSubagentActivityEntry(event("tool.result", { toolCallID: "tool_1", toolName: "shell", ok: true, output: "diff --git a/x" }, 3), "zh-CN")
  expect(toolOk).toMatchObject({ kind: "ok", title: "工具结果 · shell", body: "diff --git a/x" })

  const toolFailed = projectSubagentActivityEntry(event("tool.result", { toolCallID: "tool_2", toolName: "shell", ok: false }, 4), "zh-CN")
  expect(toolFailed).toMatchObject({ kind: "fail" })

  const permission = projectSubagentActivityEntry(event("permission.requested", { action: "shell", resource: "git push" }, 5), "zh-CN")
  expect(permission).toMatchObject({ kind: "tool", title: "权限请求", body: "git push" })

  expect(projectSubagentActivityEntry(event("assistant.text", { content: "  " }, 6), "zh-CN")).toBeUndefined()
  expect(projectSubagentActivityEntry(event("run.usage", { promptTokens: 1 }, 7), "zh-CN")).toBeUndefined()
})

test("ChatSurface coalesces and caps the subagent live activity log", () => {
  const entry = (sequence: number, kind: "think" | "text" | "tool", body?: string) => ({
    id: `child_001:${sequence}`,
    kind,
    title: kind,
    ...(body ? { body } : {}),
    time: "10:00",
  })

  let log = appendSubagentActivityLog({}, "child_001", entry(1, "think"))
  log = appendSubagentActivityLog(log, "child_001", entry(2, "think"))
  expect(log.child_001).toHaveLength(1)

  log = appendSubagentActivityLog(log, "child_001", entry(3, "text", "前半段"))
  log = appendSubagentActivityLog(log, "child_001", entry(4, "text", "后半段"))
  expect(log.child_001).toHaveLength(2)
  expect(log.child_001?.at(-1)?.body).toContain("后半段")

  expect(appendSubagentActivityLog(log, "child_001", entry(3, "text", "重复"))).toEqual(log)

  for (let sequence = 5; sequence < 30; sequence += 1) log = appendSubagentActivityLog(log, "child_001", entry(sequence, "tool"))
  expect(log.child_001).toHaveLength(20)
  expect(log.child_001?.at(-1)?.id).toBe("child_001:29")
})

test("ChatSurface groups consecutive agent items into one turn with a single header", () => {
  const items = [
    { id: "user:1", kind: "user", title: "你", content: "介绍下自己", status: "completed", localTime: "10:00" },
    { id: "exec:attempt", kind: "execution", title: "模型尝试", status: "completed", localTime: "10:00", runID: "run_1" },
    { id: "reasoning:1", kind: "reasoning", title: "模型思考", status: "completed", localTime: "10:00", runID: "run_1" },
    { id: "assistant:1", kind: "assistant", title: "Agent", content: "你好", status: "completed", localTime: "10:00", runID: "run_1" },
    { id: "status:settled", kind: "status", title: "运行已结算", status: "completed", localTime: "10:01" },
    { id: "subagent:child", kind: "subagent", title: "审查", status: "running", localTime: "10:02", runID: "run_2" },
  ] satisfies ChatItem[]

  expect([...turnStartIDs(items)]).toEqual(["exec:attempt", "subagent:child"])
})

test("ChatSurface starts a new turn when the run changes between adjacent agent items", () => {
  const items = [
    { id: "assistant:old", kind: "assistant", title: "Agent", content: "上一轮回答", status: "completed", localTime: "10:00", runID: "run_1" },
    { id: "reasoning:new", kind: "reasoning", title: "模型思考", status: "streaming", localTime: "10:05", runID: "run_2" },
    { id: "assistant:no-run", kind: "assistant", title: "Agent", content: "无 run 归属", status: "completed", localTime: "10:06" },
  ] satisfies ChatItem[]

  expect([...turnStartIDs(items)]).toEqual(["assistant:old", "reasoning:new", "assistant:no-run"])
})

function event(type: NexumEvent["type"], data: Record<string, unknown>, sequence: number, occurredAt = "2026-11-24T00:00:00.000Z", runID = "run_001"): NexumEvent {
  return {
    eventID: `event_${sequence}`,
    runID,
    type,
    sessionID: "session_001",
    sequence,
    occurredAt,
    data,
  }
}

test("工具结果行内摘要：JSON 给关键字段或体积，curl 给方法与路径", async () => {
  const { toolResultSummary } = await import("../src/chat-surface.tsx")
  expect(toolResultSummary('{"success":true,"data":{"id":"x"}}')).toBe("success")
  expect(toolResultSummary('{"success":false,"errorCode":"NEXUM_FORBIDDEN","message":"无权限"}')).toBe("failed · 无权限")
  expect(toolResultSummary(`{"a":"${"x".repeat(300)}"}`)).toMatch(/^JSON · \d+(\.\d+)? (B|KB)$/)
  expect(toolResultSummary('curl -s -X POST "$B/api/tasks" -d "{\\"projectId\\":1}"')).toBe("POST /api/tasks")
  expect(toolResultSummary('ok\n编译通过')).toBe("ok 编译通过")
  expect(toolResultSummary("   ")).toBe("")
})

test("工具调用 ID 超过 15 字符时只保留头尾", async () => {
  const { shortToolCallID } = await import("../src/chat-surface.tsx")
  expect(shortToolCallID("call_00_yyt2cs3nbgqb5jfjozaihp")).toBe("call_00_…zaihp")
  expect(shortToolCallID("shell")).toBe("shell")
})
