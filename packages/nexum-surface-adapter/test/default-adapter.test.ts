import { expect, test } from "bun:test"
import { ChatProtocolError, createChatProtocolAdapter } from "../src/index.ts"
import type { ChatMessageInput, ChatProtocolAdapter } from "../src/index.ts"

const traceId = "trace_chat_surface"

test("default adapter maps Nexum HTTP and SSE operations to the ChatSurface contract", async () => {
  const requests: Request[] = []
  const event = {
    eventID: "event_001",
    runID: "run_001",
    type: "session.completed",
    sessionID: "session_001",
    sequence: 8,
    occurredAt: "2026-11-24T00:00:00.000Z",
    data: { content: "你好" },
  } as const
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      if (request.url.includes("/events")) {
        return new Response(`data: ${JSON.stringify(event)}\n\n`, {
          headers: { "content-type": "text/event-stream" },
        })
      }
      return Response.json({ data: responseData(request), meta: { protocolVersion: "nexum.runtime.v1", traceId } })
    },
  })

  const history = await adapter.loadHistory({ sessionID: "session_001", before: 10, limit: 20, snapshotID: "snapshot_001" })
  const state = await adapter.loadState("session_001")
  const events = []
  for await (const nextEvent of adapter.subscribeEvents({ sessionID: "session_001", afterSequence: 7 })) events.push(nextEvent)
  await adapter.listSkills()
  await expect(adapter.loadAttachmentLimits?.()).resolves.toEqual({
    maxFileBytes: 100 * 1024 * 1024,
    maxBatchBytes: 256 * 1024 * 1024,
    maxAttachments: 10,
    maxInlineImageBytes: 20 * 1024 * 1024,
  })
  await adapter.loadSessionSkills?.("session_001")
  await adapter.enableSessionSkill?.({ sessionID: "session_001", skillID: "review" })
  await adapter.disableSessionSkill?.({ sessionID: "session_001", skillID: "review" })
  await adapter.sendMessage({
    sessionID: "session_001",
    text: "看附件",
    skills: [],
    attachments: [
      { name: "diagram.png", mime: "image/png", base64: "AQID" },
      { name: "archive.bin", mime: "application/octet-stream", base64: "AP8B" },
    ],
  })
  await (adapter as ChatProtocolAdapter & { steerMessage(input: ChatMessageInput): Promise<void> }).steerMessage({ sessionID: "session_001", text: "改为先总结", skills: [], attachments: [{ name: "diagram.png", mime: "image/png", base64: "AQID" }] })
  await adapter.replyPermission({ sessionID: "session_001", requestID: "permission_001", decision: "allow_once" })
  await adapter.replyQuestion({ sessionID: "session_001", requestID: "question_001", answers: [["是"]] })
  await adapter.cancelQuestion({ sessionID: "session_001", requestID: "question_001" })
  await adapter.cancelRun("session_001")
  await adapter.continueRun("session_001")
  await adapter.listSubagents!("session_001")
  await adapter.getSubagent!({ parentSessionID: "session_001", childSessionID: "child_001" })
  await adapter.startSubagent!({ parentSessionID: "session_001", kind: "spawn", name: "reviewer", text: "检查代码", mode: "continuable" })
  await adapter.promptSubagent!({ parentSessionID: "session_001", childSessionID: "child_001", text: "继续" })
  await adapter.cancelSubagent!({ parentSessionID: "session_001", childSessionID: "child_001" })
  await adapter.closeSubagent!({ parentSessionID: "session_001", childSessionID: "child_001" })

  expect(history.snapshotID).toBe("snapshot_001")
  expect(state.session.id).toBe("session_001")
  expect(events).toEqual([event])
  expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ["GET", "/api/experimental/nexum/session/session_001/messages"],
    ["GET", "/api/nexum/session/session_001/state"],
    ["GET", "/api/nexum/session/session_001/events"],
    ["GET", "/api/nexum/skills"],
    ["GET", "/api/experimental/nexum/attachment-limits"],
    ["GET", "/api/nexum/session/session_001/skills"],
    ["PUT", "/api/nexum/session/session_001/skills/review"],
    ["DELETE", "/api/nexum/session/session_001/skills/review"],
    ["POST", "/api/nexum/session/session_001/prompt"],
    ["POST", "/api/nexum/session/session_001/steer"],
    ["POST", "/api/nexum/session/session_001/permission/permission_001/reply"],
    ["POST", "/api/nexum/session/session_001/question/question_001/reply"],
    ["POST", "/api/nexum/session/session_001/question/question_001/cancel"],
    ["POST", "/api/nexum/session/session_001/cancel"],
    ["POST", "/api/experimental/nexum/session/session_001/continue"],
    ["GET", "/api/experimental/nexum/session/session_001/subagents"],
    ["GET", "/api/experimental/nexum/session/session_001/subagents/child_001"],
    ["POST", "/api/experimental/nexum/session/session_001/subagents"],
    ["POST", "/api/experimental/nexum/session/session_001/subagents/child_001/prompt"],
    ["POST", "/api/experimental/nexum/session/session_001/subagents/child_001/cancel"],
    ["POST", "/api/experimental/nexum/session/session_001/subagents/child_001/close"],
  ])
  expect(new URL(requests[0]!.url).search).toBe("?before=10&limit=20&snapshot=snapshot_001")
  expect(new URL(requests[2]!.url).search).toBe("?afterSequence=7")
  expect(await requests[8]?.json()).toEqual({
    text: "看附件",
    skills: [],
    attachments: [
      { name: "diagram.png", mime: "image/png", base64: "AQID" },
      { name: "archive.bin", mime: "application/octet-stream", base64: "AP8B" },
    ],
  })
  expect(await requests[9]?.json()).toEqual({ text: "改为先总结", skills: [], attachments: [{ name: "diagram.png", mime: "image/png", base64: "AQID" }] })
  expect(await requests[17]?.json()).toEqual({ kind: "spawn", name: "reviewer", text: "检查代码", mode: "continuable" })
  expect(await requests[18]?.json()).toEqual({ text: "继续" })
})

test("default adapter loads the stable interaction snapshot", async () => {
  const requests: Request[] = []
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: [{
          requestID: "permission_001",
          sessionID: "session_001",
          kind: "permission",
          status: "pending",
          createdAt: "2026-12-26T00:00:00.000Z",
          updatedAt: "2026-12-26T00:00:01.000Z",
          action: "shell",
          resource: "pwd",
          reason: "需要检查目录",
        }],
        meta: { protocolVersion: "nexum.runtime.v1", traceId },
      })
    },
  })

  await expect(adapter.loadInteractions?.("session_001")).resolves.toEqual([expect.objectContaining({ requestID: "permission_001", status: "pending" })])
  expect(requests).toHaveLength(1)
  expect(requests[0]?.method).toBe("GET")
  expect(new URL(requests[0]!.url).pathname).toBe("/api/experimental/nexum/session/session_001/interactions")
})

test("default adapter uploads a resource in binary chunks and waits for ready", async () => {
  const requests: Request[] = []
  const resource = { attachmentID: "att_001", name: "source.tgz", mime: "application/gzip", sizeBytes: 3, status: "ready" as const }
  const progress: number[] = []
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      const data = request.method === "PUT"
        ? { attachmentID: "att_001", chunkIndex: 0, acceptedBytes: 3, receivedBytes: 3, totalBytes: 3, status: "uploading" }
        : request.url.endsWith("/attachments")
          ? { ...resource, status: "uploading" as const, receivedBytes: 0 }
        : resource
      return Response.json({ data, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_upload" } })
    },
  })

  const result = await adapter.uploadAttachmentResource!({
    sessionID: "session_001",
    file: new File([Uint8Array.of(1, 2, 3)], "source.tgz", { type: "application/gzip", lastModified: 42 }),
    onProgress: (receivedBytes) => progress.push(receivedBytes),
  })

  expect(result).toEqual(resource)
  expect(progress).toEqual([3])
  expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ["POST", "/api/experimental/nexum/session/session_001/attachments"],
    ["PUT", "/api/experimental/nexum/session/session_001/attachments/att_001/chunks/0"],
    ["POST", "/api/experimental/nexum/session/session_001/attachments/att_001/complete"],
  ])
  expect(requests[0]!.headers.get("idempotency-key")).toMatch(/^chat:session_001:[a-f0-9]{32}:3:42$/)
  expect(await requests[0]!.clone().json()).toEqual({ name: "source.tgz", mime: "application/gzip", sizeBytes: 3 })
  expect(requests[1]!.headers.get("content-type")).toBe("application/octet-stream")
  expect(new Uint8Array(await requests[1]!.clone().arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3))
})

test("default adapter bounds upload idempotency headers for long Chinese filenames", async () => {
  const requests: Request[] = []
  const resource = { attachmentID: "att_中文", name: "西南油气孪生工具平台验证测试问题同步.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 1, status: "ready" as const }
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({ data: request.url.endsWith("/attachments") ? { ...resource, status: "uploading", receivedBytes: 0 } : resource, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_unicode_upload" } })
    },
  })

  await adapter.uploadAttachmentResource!({
    sessionID: "session_001",
    file: new File([Uint8Array.of(1)], "西南油气孪生工具平台验证测试问题同步.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", lastModified: 42 }),
  })

  const idempotencyKey = requests[0]!.headers.get("idempotency-key")
  expect(idempotencyKey).toMatch(/^chat:session_001:[a-f0-9]{32}:1:42$/)
  expect(idempotencyKey!.length).toBeLessThanOrEqual(128)

  await adapter.uploadAttachmentResource!({
    sessionID: "session_001",
    file: new File([Uint8Array.of(1)], "西南油气孪生工具平台验证测试问题同步.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", lastModified: 42 }),
  })

  expect(requests.filter((request) => request.method === "POST" && request.url.endsWith("/attachments")).map((request) => request.headers.get("idempotency-key"))).toEqual([idempotencyKey, idempotencyKey])
})

test("default adapter stops a resource upload before creating the attachment when aborted", async () => {
  const controller = new AbortController()
  controller.abort()
  const requests: Request[] = []
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      requests.push(new Request(typeof input === "string" ? input : input.toString(), init))
      return Response.json({ data: {}, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_upload_cancel" } })
    },
  })

  await expect(adapter.uploadAttachmentResource!({
    sessionID: "session_001",
    file: new File([Uint8Array.of(1)], "source.tgz", { type: "application/gzip" }),
    signal: controller.signal,
  })).rejects.toThrow("附件上传已取消")
  expect(requests).toHaveLength(0)
})

test("default adapter sorts reversed history responses by message index", async () => {
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async () => Response.json({
      data: {
        messages: [
          { index: 3, message: { role: "assistant", content: "最新回答" } },
          { index: 2, message: { role: "user", content: "第二个问题" } },
          { index: 1, message: { role: "user", content: "第一个问题" } },
        ],
        total: 3,
        hasMore: true,
        snapshotID: "snapshot_001",
        nextBefore: 1,
        lastSequence: 9,
      },
      meta: { protocolVersion: "nexum.runtime.v1", traceId },
    }),
  })

  await expect(adapter.loadHistory({ sessionID: "session_001" })).resolves.toMatchObject({
    messages: [
      { index: 1 },
      { index: 2 },
      { index: 3 },
    ],
    total: 3,
    hasMore: true,
    snapshotID: "snapshot_001",
    nextBefore: 1,
    lastSequence: 9,
  })
})

test("default adapter keeps stable Nexum error details", async () => {
  const adapter = createChatProtocolAdapter({
    fetch: async () =>
      Response.json(
        {
          errorCode: "SESSION_NOT_FOUND",
          message: "Session 不存在",
          traceId,
          meta: { protocolVersion: "nexum.runtime.v1", traceId },
        },
        { status: 404 },
      ),
  })

  await expect(adapter.loadState("missing")).rejects.toBeInstanceOf(ChatProtocolError)
  await expect(adapter.loadState("missing")).rejects.toMatchObject({
    status: 404,
    code: "SESSION_NOT_FOUND",
    traceId,
    message: "Session 不存在",
  })
})

test("default adapter switches Session Goal mode through the stable endpoint", async () => {
  const requests: Request[] = []
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({ data: { goalMode: true }, meta: { protocolVersion: "nexum.runtime.v1", traceId } })
    },
  })

  await adapter.setGoalMode?.({ sessionID: "session/001", enabled: true })

  expect(requests[0]?.method).toBe("PUT")
  expect(new URL(requests[0]!.url).pathname).toBe("/api/nexum/session/session%2F001/goal-mode")
  expect(await requests[0]?.json()).toEqual({ enabled: true })
})

test("default adapter exposes independent LLM and multimodal model controls", async () => {
  const requests: Request[] = []
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      if (request.url.endsWith("/providers")) {
        return Response.json({ data: { providers: [], generatedAt: "2026-12-01T00:00:00.000Z", modelPools: { llm: [], multimodal: [] } }, meta: { protocolVersion: "nexum.runtime.v1", traceId } })
      }
      return Response.json({ data: { id: "session_001" }, meta: { protocolVersion: "nexum.runtime.v1", traceId } })
    },
  })

  await expect(adapter.loadModelPools?.()).resolves.toEqual({ llm: [], multimodal: [] })
  await adapter.updateSessionModels?.({ sessionID: "session_001", llm: "llm-two", multimodal: null })

  expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ["GET", "/api/nexum/providers"],
    ["PATCH", "/api/nexum/session/session_001/models"],
  ])
  expect(await requests[1]?.json()).toEqual({ llm: "llm-two", multimodal: null })
})

test("default adapter derives model pools from the legacy model registry", async () => {
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      if (request.url.endsWith("/providers")) {
        return Response.json({ data: { providers: [], generatedAt: "2026-12-01T00:00:00.000Z" }, meta: { protocolVersion: "nexum.runtime.v1", traceId } })
      }
      return Response.json({
        data: {
          models: [
            {
              id: "default",
              adapterID: "default",
              presetID: "default",
              kind: "llm",
              modelType: "text-generation",
              inputModalities: ["text"],
              outputModalities: ["text"],
              capabilities: ["text", "streaming"],
              protocol: "chat-completions",
              baseUrl: "https://example.test/v1",
              model: "deepseek-v4-pro",
              credentialConfigured: true,
            },
          ],
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId },
      })
    },
  })

  await expect(adapter.loadModelPools?.()).resolves.toMatchObject({
    llm: [{ id: "default", model: "deepseek-v4-pro" }],
    multimodal: [],
  })
})

test("default adapter forwards the optional gap recovery callback", async () => {
  const requests: Request[] = []
  let calls = 0
  const event = (sequence: number, type: string) => ({
    eventID: `event_${sequence}`,
    runID: "run_001",
    type,
    sessionID: "session_001",
    sequence,
    occurredAt: "2026-12-01T00:00:00.000Z",
  })
  const adapter = createChatProtocolAdapter({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      calls += 1
      const payload = calls === 1 ? event(111, "assistant.text") : event(112, "session.completed")
      return new Response(`data: ${JSON.stringify(payload)}\n\n`, { headers: { "content-type": "text/event-stream" } })
    },
  })

  const recovered: Array<{ expectedSequence: number; receivedSequence: number }> = []
  const events = []
  for await (const event of adapter.subscribeEvents({
    sessionID: "session_001",
    onGap: async ({ expectedSequence, receivedSequence }) => {
      recovered.push({ expectedSequence, receivedSequence })
      return 111
    },
  })) events.push(event)

  expect(recovered).toEqual([{ expectedSequence: 1, receivedSequence: 111 }])
  expect(events.map((event) => event.sequence)).toEqual([112])
  expect(new URL(requests[1]!.url).searchParams.get("afterSequence")).toBe("111")
})

function responseData(request: Request) {
  if (request.url.includes("/messages")) return { messages: [], total: 0, hasMore: false, snapshotID: "snapshot_001" }
  if (request.url.endsWith("/attachment-limits")) return { maxFileBytes: 100 * 1024 * 1024, maxBatchBytes: 256 * 1024 * 1024, maxAttachments: 10, maxInlineImageBytes: 20 * 1024 * 1024 }
  if (request.url.includes("/state")) {
    return {
      session: {
        id: "session_001",
        name: "测试 Session",
        directory: "/tmp/nexum",
        status: "idle",
        createdAt: "2026-11-24T00:00:00.000Z",
        updatedAt: "2026-11-24T00:00:00.000Z",
      },
      pendingPermissions: [],
      pendingQuestions: [],
      canContinue: false,
      canCancel: false,
      lastSequence: 7,
    }
  }
  if (request.url.includes("/skills")) return []
  if (request.url.endsWith("/subagents")) return { parentSessionID: "session_001", subagents: [] }
  if (request.url.includes("/subagents/child_001") && request.url.endsWith("/prompt")) {
    return { parentSessionID: "session_001", childSessionID: "child_001", name: "reviewer", mode: "continuable", status: "started", executionID: "execution_001", idempotent: false }
  }
  if (request.url.includes("/subagents/child_001") && request.url.endsWith("/cancel")) return { childSessionID: "child_001", status: "cancelled" }
  if (request.url.includes("/subagents/child_001")) return { parentSessionID: "session_001", childSessionID: "child_001", name: "reviewer", mode: "continuable", status: "completed", depth: 1, createdAt: "2026-11-24T00:00:00.000Z", updatedAt: "2026-11-24T00:00:00.000Z" }
  if (request.url.includes("/subagents")) return { parentSessionID: "session_001", childSessionID: "child_001", name: "reviewer", mode: "continuable", status: "started", executionID: "execution_001", idempotent: false }
  return { status: "accepted" }
}
