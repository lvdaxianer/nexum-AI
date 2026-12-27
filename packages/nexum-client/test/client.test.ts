import { expect, test } from "bun:test"
import { Nexum, NexumClientError } from "../src/index.ts"

test("uses the Nexum runtime protocol for capability requests", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          protocolVersion: "nexum.runtime.v1",
          transport: { http: "json", events: "sse" },
          features: ["session"],
          eventTypes: ["session.created"],
          capabilities: [],
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_001" },
      })
    },
  })

  const result = await client.capabilities()

  expect(result.data.protocolVersion).toBe("nexum.runtime.v1")
  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/capabilities")
  expect(requests[0]?.method).toBe("GET")
})

test("manages external Agent registrations through the experimental client namespace", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          id: "remote-coder",
          displayName: "Remote Coder",
          adapterID: "http-agent",
          protocolVersion: "nexum.agent.v1",
          roles: ["coder"],
          capabilities: ["text", "streaming", "code_edit"],
          status: "available",
          transport: "http",
          endpoint: "https://agent.example.test/v1",
          authRef: "secret://remote-coder/api-key",
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_agent" },
      })
    },
  })

  await client.experimental.nexum.agent.register({
    id: "remote-coder",
    displayName: "Remote Coder",
    roles: ["coder"],
    capabilities: ["text", "streaming", "code_edit"],
    endpoint: "https://agent.example.test/v1",
    authRef: "secret://remote-coder/api-key",
  })
  await client.experimental.nexum.agent.list()
  await client.experimental.nexum.agent.health({ id: "remote-coder" })

  expect(requests[0]?.url).toBe("http://nexum.test/api/experimental/nexum/agents")
  expect(requests[0]?.method).toBe("POST")
  expect(requests[1]?.url).toBe("http://nexum.test/api/experimental/nexum/agents")
  expect(requests[1]?.method).toBe("GET")
  expect(requests[2]?.url).toBe("http://nexum.test/api/experimental/nexum/agents/remote-coder/health")
  expect(requests[2]?.method).toBe("GET")
})

test("updates external Agent status and capability snapshots", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({ data: {}, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_agent_update" } })
    },
  })

  await client.experimental.nexum.agent.update({ id: "remote-coder", status: "disabled", capabilities: ["text"] })
  await client.experimental.nexum.agent.enable({ id: "remote-coder" })
  await client.experimental.nexum.agent.disable({ id: "remote-coder" })

  expect(requests[0]?.url).toBe("http://nexum.test/api/experimental/nexum/agents/remote-coder")
  expect(requests[0]?.method).toBe("PATCH")
  expect(await requests[0]?.clone().json()).toEqual({ status: "disabled", capabilities: ["text"] })
  expect(await requests[1]?.clone().json()).toEqual({ status: "available" })
  expect(await requests[2]?.clone().json()).toEqual({ status: "disabled" })
})

test("queries the provider catalog through the model client namespace", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { providers: [], generatedAt: "2026-11-26T00:00:00.000Z" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_provider" },
      })
    },
  })

  expect((await client.experimental.nexum.model.catalog()).data.providers).toEqual([])
  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/providers")
  expect(requests[0]?.method).toBe("GET")
})

test("updates both Session model bindings through the model-pools endpoint", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "session_001", modelBindings: { llm: { modelID: "llm-two" } } },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_models" },
      })
    },
  })

  await client.experimental.nexum.session.models({ sessionID: "session_001", llm: "llm-two", multimodal: null })

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/session/session_001/models")
  expect(requests[0]?.method).toBe("PATCH")
  expect(await requests[0]?.json()).toEqual({ llm: "llm-two", multimodal: null })
})

test("uploads and retrieves Session attachment resources through the client namespace", async () => {
  const requests: Request[] = []
  const resource = { attachmentID: "att_001", name: "source.tgz", mime: "application/gzip", sizeBytes: 3, status: "ready" as const }
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      const url = new URL(request.url)
      const data = url.pathname.endsWith("/prompt")
        ? { status: "accepted" }
        : url.pathname.endsWith("/chunks/0")
          ? { attachmentID: "att_001", chunkIndex: 0, acceptedBytes: 3, receivedBytes: 3, totalBytes: 3, status: "uploading" }
          : url.pathname.endsWith("/search")
            ? [{ attachmentID: "att_001", path: "README.md", content: "hello", startLine: 1, endLine: 1, score: 1 }]
            : url.pathname.endsWith("/read")
              ? { attachmentID: "att_001", path: "README.md", content: "hello", startLine: 1, endLine: 1 }
              : resource
      return Response.json({ data, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_attachment" } })
    },
  })

  await client.experimental.nexum.session.attachments.create({
    sessionID: "session/001",
    name: resource.name,
    mime: resource.mime,
    sizeBytes: resource.sizeBytes,
    idempotencyKey: "upload-001",
  })
  const chunkSource = Uint8Array.of(9, 1, 2, 3, 8).subarray(1, 4)
  await client.experimental.nexum.session.attachments.chunk({ sessionID: "session/001", attachmentID: "att_001", chunkIndex: 0, bytes: chunkSource })
  await client.experimental.nexum.session.attachments.complete({ sessionID: "session/001", attachmentID: "att_001" })
  await client.experimental.nexum.session.attachments.status({ sessionID: "session/001", attachmentID: "att_001" })
  await client.experimental.nexum.session.attachments.search({ sessionID: "session/001", attachmentID: "att_001", query: "hello" })
  await client.experimental.nexum.session.attachments.read({ sessionID: "session/001", attachmentID: "att_001", path: "README.md", startLine: 1, endLine: 2 })
  await client.experimental.nexum.session.prompt({ sessionID: "session/001", text: "分析", attachmentResources: [{ attachmentID: "att_001" }] })

  expect(new URL(requests[0]!.url).pathname).toBe("/api/experimental/nexum/session/session%2F001/attachments")
  expect(requests[0]!.headers.get("idempotency-key")).toBe("upload-001")
  expect(await requests[0]!.clone().json()).toEqual({ name: "source.tgz", mime: "application/gzip", sizeBytes: 3 })
  expect(new URL(requests[1]!.url).pathname).toBe("/api/experimental/nexum/session/session%2F001/attachments/att_001/chunks/0")
  expect(requests[1]!.headers.get("content-type")).toBe("application/octet-stream")
  expect(new Uint8Array(await requests[1]!.clone().arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3))
  expect(new URL(requests[5]!.url).searchParams.get("path")).toBe("README.md")
  expect(await requests[6]!.clone().json()).toEqual({ text: "分析", attachmentResources: [{ attachmentID: "att_001" }] })
})

test("sends protocol-neutral model adapter metadata without exposing credentials in the client type", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          adapterID: "deepseek",
          presetID: "deepseek-chat",
          protocol: "messages",
          modelType: "text-generation",
          inputModalities: ["text"],
          outputModalities: ["text"],
          capabilities: ["text", "reasoning", "streaming"],
          baseUrl: "https://api.deepseek.com/anthropic",
          model: "deepseek-chat",
          credentialConfigured: true,
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_model" },
      })
    },
  })

  const result = await client.experimental.nexum.model.update({
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    protocol: "messages",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
    credentialRef: "DEEPSEEK_API_KEY",
  })

  expect(result.data.adapterID).toBe("deepseek")
  expect(await requests[0]?.json()).toEqual({
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    protocol: "messages",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
    credentialRef: "DEEPSEEK_API_KEY",
  })
})

test("reads and updates the experimental global locale", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          locale: "en-US",
          promptProfile: {
            version: "1",
            locale: "en-US",
            displayName: "English",
            outputLanguage: "English",
            reasoningLanguage: "English",
          },
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_locale" },
      })
    },
  })

  expect((await client.experimental.nexum.locale.get()).data.locale).toBe("en-US")
  await client.experimental.nexum.locale.update({ locale: "ja-JP" })

  expect(requests[0]?.url).toBe("http://nexum.test/api/experimental/nexum/locale")
  expect(requests[0]?.method).toBe("GET")
  expect(requests[1]?.url).toBe("http://nexum.test/api/experimental/nexum/locale")
  expect(requests[1]?.method).toBe("PUT")
  expect(await requests[1]?.json()).toEqual({ locale: "ja-JP" })
})

test("manages typed model registry entries through the experimental client namespace", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "vision-parser", kind: "multimodal", protocol: "messages", capabilities: ["text", "vision"], credentialConfigured: true },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_models" },
      })
    },
  })

  await client.experimental.nexum.models.upsert({
    id: "vision-parser",
    kind: "multimodal",
    protocol: "messages",
    capabilities: ["text", "vision"],
    baseUrl: "https://vision.example.com/v1",
    model: "vision-model",
    credential: "secret",
  })
  await client.experimental.nexum.models.setDefault({ id: "vision-parser" })

  expect(requests[0]?.url).toBe("http://nexum.test/api/experimental/nexum/models")
  expect(requests[0]?.method).toBe("PUT")
  expect(await requests[0]?.clone().json()).toMatchObject({ protocol: "messages" })
  expect(requests[1]?.url).toBe("http://nexum.test/api/experimental/nexum/models/vision-parser/default")
  expect(requests[1]?.method).toBe("PUT")
})

test("uses the experimental continue endpoint without appending a duplicate prompt", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { status: "accepted" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_continue" },
      })
    },
  })

  const result = await client.experimental.nexum.session.continue({ sessionID: "session_001" })

  expect(result.data.status).toBe("accepted")
  expect(requests[0]?.url).toBe("http://nexum.test/api/experimental/nexum/session/session_001/continue")
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.text()).toBe("{}")
})

test("uses the experimental subagent catalog and control endpoints", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({ data: request.method === "GET" ? { parentSessionID: "parent_001", subagents: [] } : { childSessionID: "child_001", status: "started", executionID: "exec_001", idempotent: false, name: "worker", mode: "continuable" }, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_subagent" } })
    },
  })

  await client.experimental.nexum.subagent.list({ parentSessionID: "parent_001" })
  await client.experimental.nexum.subagent.start({ parentSessionID: "parent_001", kind: "spawn", name: "worker", text: "inspect" })
  await client.experimental.nexum.subagent.prompt({ parentSessionID: "parent_001", childSessionID: "child_001", text: "continue" })
  await client.experimental.nexum.subagent.cancel({ parentSessionID: "parent_001", childSessionID: "child_001" })
  await client.experimental.nexum.subagent.close({ parentSessionID: "parent_001", childSessionID: "child_001" })

  expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
    "GET /api/experimental/nexum/session/parent_001/subagents",
    "POST /api/experimental/nexum/session/parent_001/subagents",
    "POST /api/experimental/nexum/session/parent_001/subagents/child_001/prompt",
    "POST /api/experimental/nexum/session/parent_001/subagents/child_001/cancel",
    "POST /api/experimental/nexum/session/parent_001/subagents/child_001/close",
  ])
  expect(await requests[1]?.json()).toMatchObject({ kind: "spawn", name: "worker", text: "inspect" })
})

test("exposes the protocol-neutral WorkItem and Workspace lifecycle surface", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      if (request.url.endsWith("/events")) {
        return new Response(
          `id: event_1\ndata: ${JSON.stringify({
            eventID: "event_1",
            runID: "workspace-lifecycle:work-item-001",
            type: "work-item.created",
            sessionID: "work-item:work-item-001",
            sequence: 1,
            occurredAt: "2026-12-20T00:00:00.000Z",
            data: { workItemID: "work-item-001", kind: "todo", status: "backlog" },
          })}\n\n`,
          { headers: { "content-type": "text/event-stream" } },
        )
      }
      return Response.json({ data: request.method === "GET" ? { workItems: [] } : { workItem: { workItemID: "work-item-001" } }, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_work_item" } })
    },
  })

  await client.experimental.nexum.workItem.createTodo({ title: "验证生命周期" })
  await client.experimental.nexum.workItem.list()
  await client.experimental.nexum.workItem.get({ workItemID: "work-item-001" })
  await client.experimental.nexum.workspace.get({ workspaceID: "workspace-001" })
  const events = []
  for await (const event of client.experimental.nexum.workItem.events({ workItemID: "work-item-001" }, { closeOnStreamEnd: true })) {
    events.push(event)
  }

  expect(events[0]?.type).toBe("work-item.created")
  expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
    "POST /api/experimental/nexum/work-items/todo",
    "GET /api/experimental/nexum/work-items",
    "GET /api/experimental/nexum/work-items/work-item-001",
    "GET /api/experimental/nexum/workspaces/workspace-001",
    "GET /api/experimental/nexum/work-items/work-item-001/events",
  ])
})

test("sends structured Skill references without inferring them from text", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({ data: { status: "accepted" }, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_prompt" } })
    },
  })

  await client.experimental.nexum.session.prompt({
    sessionID: "session_001",
    text: "这里的 @known-skill 只是说明文字",
    skills: [],
  })

  expect(await requests[0]?.json()).toEqual({ text: "这里的 @known-skill 只是说明文字", skills: [] })
})

test("sends the Prompt idempotency key and exposes the execution identity", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { status: "accepted", executionID: "run_001" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_prompt_idempotency" },
      })
    },
  })

  const result = await client.session.prompt({
    sessionID: "session_001",
    text: "可重试 Prompt",
    idempotencyKey: "prompt_001",
  })

  expect(result.data).toEqual({ status: "accepted", executionID: "run_001" })
  expect(await requests[0]?.json()).toMatchObject({ text: "可重试 Prompt", idempotencyKey: "prompt_001" })
})

test("manages Session Skill bindings through the session client namespace", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { skillID: "review", skillDigest: "digest-review", status: "enabled", updatedAt: "2026-12-05T00:00:00.000Z" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_session_skill" },
      })
    },
  })

  await client.experimental.nexum.session.skills.list({ sessionID: "session_001" })
  await client.experimental.nexum.session.skills.addMany({
    sessionID: "session_001",
    skills: [{ name: "review" }, { name: "testing", path: "/workspace/skills/testing" }],
  })
  await client.experimental.nexum.session.skills.enable({ sessionID: "session_001", name: "review" })
  await client.experimental.nexum.session.skills.disable({ sessionID: "session_001", name: "review" })

  expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
    "GET /api/nexum/session/session_001/skills",
    "POST /api/nexum/session/session_001/skills",
    "PUT /api/nexum/session/session_001/skills/review",
    "DELETE /api/nexum/session/session_001/skills/review",
  ])
  expect(await requests[1]?.json()).toEqual([{ name: "review" }, { name: "testing", path: "/workspace/skills/testing" }])
})

test("sends image attachments with the session prompt", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({ data: { status: "accepted" }, meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_image" } })
    },
  })

  await client.experimental.nexum.session.prompt({
    sessionID: "session_001",
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })

  expect(await requests[0]?.json()).toEqual({
    text: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
  })
})

test("reconnects an SSE stream from the last event cursor", async () => {
  const requests: Request[] = []
  let calls = 0
  const event = (sequence: number, type: string) => `event: ${type}\nid: event_${sequence}\ndata: ${JSON.stringify({ eventID: `event_${sequence}`, runID: "run_001", type, sessionID: "session_001", sequence, occurredAt: "2026-12-01T00:00:00.000Z" })}\n\n`
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      calls += 1
      return calls === 1
        ? new Response(event(1, "tool.completed"), { headers: { "content-type": "text/event-stream" } })
        : new Response(event(2, "session.completed"), { headers: { "content-type": "text/event-stream" } })
    },
  })

  const events = []
  for await (const item of client.experimental.nexum.session.events({ sessionID: "session_001" }, { reconnectBaseDelayMs: 0 })) {
    events.push(item)
  }

  expect(events.map((item) => item.sequence)).toEqual([1, 2])
  expect(requests[1]?.headers.get("last-event-id")).toBe("event_1")
  expect(new URL(requests[1]!.url).searchParams.get("afterSequence")).toBe("1")
})

test("starts an SSE stream from the caller-provided event ID cursor", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      requests.push(new Request(typeof input === "string" ? input : input.toString(), init))
      return new Response("data: " + JSON.stringify({ eventID: "event_2", runID: "run_001", type: "session.completed", sessionID: "session_001", sequence: 2 }) + "\n\n", { headers: { "content-type": "text/event-stream" } })
    },
  })

  for await (const _event of client.experimental.nexum.session.events({ sessionID: "session_001" }, { afterEventID: "event_1" })) {}

  expect(requests[0]?.headers.get("last-event-id")).toBe("event_1")
})

test("does not duplicate a completed Tool after SSE reconnect", async () => {
  let calls = 0
  const event = (sequence: number, type: string) => `id: event_${sequence}\ndata: ${JSON.stringify({ eventID: `event_${sequence}`, runID: "run_001", type, sessionID: "session_001", sequence, occurredAt: "2026-12-01T00:00:00.000Z" })}\n\n`
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => {
      calls += 1
      if (calls === 1) return new Response(event(1, "tool.completed"), { headers: { "content-type": "text/event-stream" } })
      return new Response(`${event(1, "tool.completed")}${event(2, "session.completed")}`, { headers: { "content-type": "text/event-stream" } })
    },
  })

  const events = []
  for await (const item of client.experimental.nexum.session.events({ sessionID: "session_001" }, { reconnectBaseDelayMs: 0 })) {
    events.push(item)
  }

  expect(events.map((item) => item.sequence)).toEqual([1, 2])
})

test("stops SSE consumption when the event sequence has a gap", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response(
      `data: ${JSON.stringify({ eventID: "event_3", runID: "run_001", type: "session.completed", sessionID: "session_001", sequence: 3 })}\n\n`,
      { headers: { "content-type": "text/event-stream" } },
    ),
  })

  const consume = async () => {
    for await (const _event of client.experimental.nexum.session.events({ sessionID: "session_001" })) {}
  }

  await expect(consume()).rejects.toMatchObject({ code: "NEXUM_EVENT_GAP" } satisfies Partial<NexumClientError>)
})

test("resumes SSE consumption after the caller rebuilds state and history on a gap", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response(
      `data: ${JSON.stringify({ eventID: "event_3", runID: "run_001", type: "session.completed", sessionID: "session_001", sequence: 3 })}\n\n`,
      { headers: { "content-type": "text/event-stream" } },
    ),
  })

  const recovered: Array<{ sessionID: string; expectedSequence: number; receivedSequence: number }> = []
  const events = []
  for await (const event of client.experimental.nexum.session.events(
    { sessionID: "session_001" },
    {
      onGap: async (input) => {
        recovered.push(input)
        return 2
      },
    },
  )) {
    events.push(event)
  }

  expect(recovered).toEqual([{ sessionID: "session_001", expectedSequence: 1, receivedSequence: 3 }])
  expect(events.map((event) => event.sequence)).toEqual([3])
})

test("reopens SSE from the recovered high-water mark without replaying the gap event", async () => {
  const requests: Request[] = []
  let calls = 0
  const event = (sequence: number, type: string) => `data: ${JSON.stringify({ eventID: `event_${sequence}`, runID: "run_001", type, sessionID: "session_001", sequence, occurredAt: "2026-12-01T00:00:00.000Z" })}\n\n`
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      requests.push(new Request(typeof input === "string" ? input : input.toString(), init))
      calls += 1
      return new Response(calls === 1 ? event(111, "assistant.text") : `${event(112, "assistant.text")}${event(113, "session.completed")}`, { headers: { "content-type": "text/event-stream" } })
    },
  })

  const recovered: Array<{ expectedSequence: number; receivedSequence: number }> = []
  const events = []
  for await (const nextEvent of client.experimental.nexum.session.events(
    { sessionID: "session_001" },
    {
      onGap: async ({ expectedSequence, receivedSequence }) => {
        recovered.push({ expectedSequence, receivedSequence })
        return 111
      },
    },
  )) events.push(nextEvent)

  expect(recovered).toEqual([{ expectedSequence: 1, receivedSequence: 111 }])
  expect(events.map((event) => event.sequence)).toEqual([112, 113])
  expect(new URL(requests[1]!.url).searchParams.get("afterSequence")).toBe("111")
})

test("rejects a recovered cursor that moves backwards", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response(
      `data: ${JSON.stringify({ eventID: "event_111", runID: "run_001", type: "assistant.text", sessionID: "session_001", sequence: 111 })}\n\n`,
      { headers: { "content-type": "text/event-stream" } },
    ),
  })

  const consume = async () => {
    for await (const _event of client.experimental.nexum.session.events(
      { sessionID: "session_001" },
      { afterSequence: 100, onGap: async () => 99 },
    )) {}
  }

  await expect(consume()).rejects.toMatchObject({ code: "NEXUM_EVENT_GAP" } satisfies Partial<NexumClientError>)
})

test("finishes after a terminal snapshot recovery without opening another SSE", async () => {
  let calls = 0
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => {
      calls += 1
      return new Response(
        `data: ${JSON.stringify({ eventID: "event_111", runID: "run_001", type: "assistant.text", sessionID: "session_001", sequence: 111 })}\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      )
    },
  })

  const events = []
  for await (const event of client.experimental.nexum.session.events(
    { sessionID: "session_001" },
    { onGap: async () => ({ sequence: 111, terminal: true }) },
  )) events.push(event)

  expect(calls).toBe(1)
  expect(events).toEqual([])
})

test("does not reconnect repeatedly when gap recovery fails", async () => {
  let calls = 0
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => {
      calls += 1
      return new Response(
        `data: ${JSON.stringify({ eventID: "event_111", runID: "run_001", type: "assistant.text", sessionID: "session_001", sequence: 111 })}\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      )
    },
  })

  const consume = async () => {
    for await (const _event of client.experimental.nexum.session.events(
      { sessionID: "session_001" },
      { onGap: async () => { throw new Error("state/messages unavailable") } },
    )) {}
  }

  await expect(consume()).rejects.toMatchObject({ code: "NEXUM_EVENT_GAP" } satisfies Partial<NexumClientError>)
  expect(calls).toBe(1)
})

test("ignores transport.connected sequence zero without triggering a gap", async () => {
  const event = (sequence: number, type: string) => `data: ${JSON.stringify({ eventID: `event_${sequence}`, runID: "run_001", type, sessionID: "session_001", sequence, occurredAt: "2026-12-01T00:00:00.000Z" })}\n\n`
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response(`${event(0, "transport.connected")}${event(1, "session.completed")}`, { headers: { "content-type": "text/event-stream" } }),
  })

  let gapCalls = 0
  const events = []
  for await (const nextEvent of client.experimental.nexum.session.events({ sessionID: "session_001" }, { onGap: async () => { gapCalls += 1; return 0 } })) events.push(nextEvent)

  expect(gapCalls).toBe(0)
  expect(events.map((event) => event.sequence)).toEqual([1])
})

test("returns a stable transport error after bounded SSE reconnects", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => { throw new Error("socket closed") },
  })

  const consume = async () => {
    for await (const _event of client.experimental.nexum.session.events({ sessionID: "session_001" }, { maxReconnects: 2, reconnectBaseDelayMs: 0 })) {}
  }

  await expect(consume()).rejects.toMatchObject({ code: "NEXUM_TRANSPORT_ERROR" } satisfies Partial<NexumClientError>)
})

test("deletes a session through the stable DELETE endpoint", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "session_001", deleted: true },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_delete" },
      })
    },
  })

  const result = await client.experimental.nexum.session.delete({ sessionID: "session/001" })

  expect(result.data).toEqual({ id: "session_001", deleted: true })
  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/session/session%2F001")
  expect(requests[0]?.method).toBe("DELETE")
  expect(await requests[0]?.text()).toBe("")
})

test("creates a Session with an explicit Agent mode", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          id: "session_001",
          name: "计划会话",
          directory: "/workspace/demo",
          status: "idle",
          mode: "plan",
          createdAt: "2026-11-27T00:00:00.000Z",
          updatedAt: "2026-11-27T00:00:00.000Z",
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_create_mode" },
      })
    },
  })

  const result = await client.experimental.nexum.session.create({ directory: "/workspace/demo", mode: "plan" })

  expect(result.data.mode).toBe("plan")
  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/session")
  expect(await requests[0]?.json()).toEqual({ directory: "/workspace/demo", mode: "plan" })
})

test("creates and updates a Session prompt through the stable client methods", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          id: "session_001",
          name: "会话",
          directory: "/workspace/demo",
          status: "idle",
          mode: "build",
          sessionPrompt: "只输出结论",
          createdAt: "2026-12-04T00:00:00.000Z",
          updatedAt: "2026-12-04T00:00:00.000Z",
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_session_prompt" },
      })
    },
  })

  const created = await client.experimental.nexum.session.create({
    directory: "/workspace/demo",
    sessionPrompt: "只输出结论",
  })
  const updated = await client.experimental.nexum.session.update({
    sessionID: "session_001",
    sessionPrompt: "使用表格输出",
  })

  expect(created.data.sessionPrompt).toBe("只输出结论")
  expect(updated.data.sessionPrompt).toBe("只输出结论")
  expect(await requests[0]?.json()).toEqual({ directory: "/workspace/demo", sessionPrompt: "只输出结论" })
  expect(await requests[1]?.json()).toEqual({ sessionPrompt: "使用表格输出" })
})

test("forks a Session through the experimental endpoint", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: {
          id: "session_forked",
          name: "Forked Session",
          directory: "/workspace/demo",
          status: "idle",
          mode: "plan",
          createdAt: "2026-12-02T00:00:00.000Z",
          updatedAt: "2026-12-02T00:00:00.000Z",
        },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_fork" },
      })
    },
  })

  const result = await client.experimental.nexum.session.fork({ sessionID: "session/001", name: "Forked Session" })

  expect(result.data.id).toBe("session_forked")
  expect(requests[0]?.url).toBe("http://nexum.test/api/experimental/nexum/session/session%2F001/fork")
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.json()).toEqual({ name: "Forked Session" })
})

test("uses stable Session messages, Continue, and Fork methods with idempotency keys", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { status: "accepted", id: "session_forked", messages: [], nextBefore: null },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_stable_chat" },
      })
    },
  })

  await client.session.messages({ sessionID: "session_001", limit: 10 })
  await client.session.continue({ sessionID: "session_001", idempotencyKey: "continue_001" })
  await client.session.fork({ sessionID: "session_001", idempotencyKey: "fork_001" })

  expect(requests.map((request) => request.url)).toEqual([
    "http://nexum.test/api/nexum/session/session_001/messages?limit=10",
    "http://nexum.test/api/nexum/session/session_001/continue",
    "http://nexum.test/api/nexum/session/session_001/fork",
  ])
  expect(await requests[1]?.json()).toEqual({ idempotencyKey: "continue_001" })
  expect(await requests[2]?.json()).toEqual({ idempotencyKey: "fork_001" })
})

test("switches a session Agent mode through the stable mode endpoint", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "session_001", mode: "plan", status: "idle" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_mode" },
      })
    },
  })

  const result = await client.experimental.nexum.session.setMode({ sessionID: "session/001", mode: "plan" })

  expect(result.data).toMatchObject({ id: "session_001", mode: "plan" })
  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/session/session%2F001/mode")
  expect(requests[0]?.method).toBe("PUT")
  expect(await requests[0]?.json()).toEqual({ mode: "plan" })
})

test("switches Session goal mode through the stable goal-mode endpoint", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "session_001", goalMode: true, status: "idle", mode: "build" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_goal_mode" },
      })
    },
  })

  const result = await client.experimental.nexum.session.setGoalMode({ sessionID: "session/001", enabled: true })

  expect(result.data).toMatchObject({ id: "session_001", goalMode: true })
  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/session/session%2F001/goal-mode")
  expect(requests[0]?.method).toBe("PUT")
  expect(await requests[0]?.json()).toEqual({ enabled: true })
})

test("manages Skill registrations by name and path through the Nexum client", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "metric-view-lifecycle", deleted: true, sourceDeleted: true },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_skill" },
      })
    },
  })

  await client.experimental.nexum.skill.register({ name: "metric-view-lifecycle", path: "/workspace/skills/metric-view-lifecycle" })
  await client.experimental.nexum.skill.registerMany([
    { name: "review", path: "/workspace/skills/review" },
    { name: "testing", path: "/workspace/skills/testing" },
  ])
  await client.experimental.nexum.skill.refresh({ name: "metric-view-lifecycle" })
  await client.experimental.nexum.skill.unregister({ name: "metric-view-lifecycle" })
  await client.experimental.nexum.skill.remove({ name: "metric-view-lifecycle" })

  expect(requests.map((request) => [request.method, request.url])).toEqual([
    ["POST", "http://nexum.test/api/nexum/skills/register"],
    ["POST", "http://nexum.test/api/nexum/skills/register"],
    ["POST", "http://nexum.test/api/nexum/skills/refresh"],
    ["DELETE", "http://nexum.test/api/nexum/skills/metric-view-lifecycle"],
    ["DELETE", "http://nexum.test/api/nexum/skills/metric-view-lifecycle/source"],
  ])
  expect(await requests[0]?.json()).toEqual({ name: "metric-view-lifecycle", path: "/workspace/skills/metric-view-lifecycle" })
  expect(await requests[1]?.json()).toEqual([
    { name: "review", path: "/workspace/skills/review" },
    { name: "testing", path: "/workspace/skills/testing" },
  ])
  expect(await requests[2]?.json()).toEqual({ name: "metric-view-lifecycle" })
  expect(await requests[3]?.text()).toBe("")
})

test("manages the default role prompt through the Nexum client", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { prompt: "使用中文回答。", source: "custom" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_role" },
      })
    },
  })

  await client.experimental.nexum.rolePrompt.get()
  await client.experimental.nexum.rolePrompt.update({ prompt: "使用中文回答。" })
  await client.experimental.nexum.rolePrompt.reset()

  expect(requests.map((request) => [request.method, request.url])).toEqual([
    ["GET", "http://nexum.test/api/nexum/role-prompt"],
    ["PUT", "http://nexum.test/api/nexum/role-prompt"],
    ["DELETE", "http://nexum.test/api/nexum/role-prompt"],
  ])
  expect(await requests[1]?.json()).toEqual({ prompt: "使用中文回答。" })
})

test("manages Plugin activation through the Nexum client", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { pluginID: "crm", sessionID: "session_001", status: "active", source: "explicit" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_plugin" },
      })
    },
  })

  await client.experimental.nexum.plugin.list()
  await client.experimental.nexum.plugin.detail({ id: "crm" })
  await client.experimental.nexum.plugin.activate({ id: "crm", sessionID: "session_001" })
  await client.experimental.nexum.plugin.deactivate({ id: "crm", sessionID: "session_001" })

  expect(requests.map((request) => [request.method, request.url])).toEqual([
    ["GET", "http://nexum.test/api/nexum/plugins"],
    ["GET", "http://nexum.test/api/nexum/plugins/crm"],
    ["POST", "http://nexum.test/api/nexum/plugins/crm/activate"],
    ["POST", "http://nexum.test/api/nexum/plugins/crm/deactivate"],
  ])
  expect(await requests[2]?.json()).toEqual({ sessionID: "session_001" })
  expect(await requests[3]?.json()).toEqual({ sessionID: "session_001" })
})

test("manages permission policy rules through the stable policy endpoints", async () => {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data: { id: "policy_001", deleted: true },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_policy" },
      })
    },
  })

  await client.experimental.nexum.permissionPolicy.list()
  await client.experimental.nexum.permissionPolicy.list({ sessionID: "session/001" })
  await client.experimental.nexum.permissionPolicy.create({ action: "shell", resource: "git *", effect: "allow" })
  await client.experimental.nexum.permissionPolicy.update({ ruleID: "policy/001", effect: "deny" })
  await client.experimental.nexum.permissionPolicy.remove({ ruleID: "policy/001" })

  expect(requests.map((request) => [request.method, request.url])).toEqual([
    ["GET", "http://nexum.test/api/nexum/permission/policy"],
    ["GET", "http://nexum.test/api/nexum/permission/policy?sessionID=session%2F001"],
    ["POST", "http://nexum.test/api/nexum/permission/policy"],
    ["PUT", "http://nexum.test/api/nexum/permission/policy/policy%2F001"],
    ["DELETE", "http://nexum.test/api/nexum/permission/policy/policy%2F001"],
  ])
  expect(await requests[2]?.json()).toEqual({ action: "shell", resource: "git *", effect: "allow" })
  expect(await requests[3]?.json()).toEqual({ effect: "deny" })
  expect(await requests[4]?.text()).toBe("")
})

test("surfaces permission policy conflicts as NexumClientError with the stable code", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () =>
      Response.json(
        {
          errorCode: "NEXUM_PERMISSION_POLICY_CONFLICT",
          message: "相同作用域下已存在同规则",
          traceId: "trace_conflict",
          meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_conflict" },
        },
        { status: 409 },
      ),
  })

  const failure = await client.experimental.nexum.permissionPolicy
    .create({ action: "shell", resource: "git *", effect: "allow" })
    .catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(NexumClientError)
  expect((failure as NexumClientError).status).toBe(409)
  expect((failure as NexumClientError).code).toBe("NEXUM_PERMISSION_POLICY_CONFLICT")
  expect((failure as NexumClientError).traceId).toBe("trace_conflict")
})

test("maps an HTML 502 JSON response to NexumClientError instead of SyntaxError", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response("<html><body>Bad Gateway</body></html>", {
      status: 502,
      headers: { "content-type": "text/html" },
    }),
  })

  const failure = await client.experimental.nexum.permissionPolicy
    .create({ action: "shell", resource: "git *", effect: "allow" })
    .catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(NexumClientError)
  expect(failure).not.toBeInstanceOf(SyntaxError)
  expect(failure).toMatchObject({ status: 502, code: "NEXUM_HTTP_ERROR" })
  expect((failure as NexumClientError).message).toContain("HTML")
})

test("maps an HTML 504 event response to NexumClientError instead of SyntaxError", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response("<html><body>Gateway Timeout</body></html>", {
      status: 504,
      headers: { "content-type": "text/html" },
    }),
  })

  const consume = async () => {
    for await (const _event of client.experimental.nexum.session.events({ sessionID: "session_001" })) {}
  }

  await expect(consume()).rejects.toMatchObject({ status: 504, code: "NEXUM_HTTP_ERROR" } satisfies Partial<NexumClientError>)
})

test("maps malformed JSON errors to NexumClientError instead of SyntaxError", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response("{broken", {
      status: 502,
      headers: { "content-type": "application/json" },
    }),
  })

  const failure = await client.experimental.nexum.permissionPolicy
    .create({ action: "shell", resource: "git *", effect: "allow" })
    .catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(NexumClientError)
  expect(failure).not.toBeInstanceOf(SyntaxError)
  expect(failure).toMatchObject({ status: 502, code: "NEXUM_HTTP_ERROR" })
})

test("preserves structured JSON error fields from a non-2xx response", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => Response.json({
      errorCode: "NEXUM_GATEWAY_OVERLOADED",
      message: "网关暂时繁忙",
      traceId: "trace_gateway",
    }, { status: 503 }),
  })

  const failure = await client.experimental.nexum.permissionPolicy
    .create({ action: "shell", resource: "git *", effect: "allow" })
    .catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(NexumClientError)
  expect(failure).toMatchObject({ status: 503, code: "NEXUM_GATEWAY_OVERLOADED", message: "网关暂时繁忙", traceId: "trace_gateway" })
})
