import { expect, test } from "bun:test"
import {
  NEXUM_BROWSER_ACTION_TYPES,
  NEXUM_BROWSER_BACKENDS,
  NEXUM_BROWSER_CAPABILITIES,
  NEXUM_BROWSER_ERROR_CODES,
  NEXUM_BROWSER_EVENT_TYPES,
  NEXUM_BROWSER_LIMITS,
  NEXUM_BROWSER_TOOL_NAMES,
  type BrowserAction,
  type BrowserConsoleMessage,
  type BrowserLoginInput,
  type BrowserNetworkRequest,
  type BrowserObservation,
  type BrowserRequestInput,
  type BrowserRequestResult,
  type BrowserSession,
  type BrowserSelection,
} from "../src/index.ts"
import type { BrowserInspectBatchInput, BrowserInspectBatchResult } from "../src/index.ts"

test("Browser Protocol 暴露统一 backend、capability、tool 和 event 枚举", () => {
  expect(NEXUM_BROWSER_BACKENDS).toEqual(["headed-local", "headless-local", "cdp-attach", "headless-remote"])
  expect(NEXUM_BROWSER_CAPABILITIES).toContain("browser.observe")
  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_screenshot")
  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_console_messages")
  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_network_requests")
  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_request")
  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_login")
  expect(NEXUM_BROWSER_CAPABILITIES).toContain("browser.console.read")
  expect(NEXUM_BROWSER_CAPABILITIES).toContain("browser.network.read")
  expect(NEXUM_BROWSER_CAPABILITIES).toContain("browser.request")
  expect(NEXUM_BROWSER_CAPABILITIES).toContain("browser.auth.login")
  expect(NEXUM_BROWSER_ACTION_TYPES).toContain("wait")
  expect(NEXUM_BROWSER_EVENT_TYPES).toContain("browser.console.error")
  expect(NEXUM_BROWSER_ERROR_CODES).toContain("browser_observation_stale")
  expect(NEXUM_BROWSER_ERROR_CODES).toContain("browser_request_denied")
  expect(NEXUM_BROWSER_ERROR_CODES).toContain("browser_sensitive_data_denied")
  expect(NEXUM_BROWSER_LIMITS).toEqual({ diagnosticItems: 500, diagnosticTextBytes: 8 * 1024, requestBodyBytes: 64 * 1024, requestTimeoutMs: 30_000, inspectBatchItems: 32, inspectBatchURLLength: 2_048 })
})

test("Browser Protocol 定义 bounded diagnostics、request 和 credentialRef login 输入", () => {
  const consoleMessage: BrowserConsoleMessage = {
    level: "error",
    text: "request failed",
    timestamp: "2026-12-29T00:00:00.000Z",
  }
  const networkRequest: BrowserNetworkRequest = {
    requestID: "request_001",
    url: "https://example.com/api",
    method: "GET",
    status: 200,
    durationMs: 12,
  }
  const request: BrowserRequestInput = {
    url: "https://example.com/api",
    method: "GET",
    timeoutMs: 5000,
  }
  const response: BrowserRequestResult = {
    status: 200,
    headers: { "content-type": "application/json" },
    bodyRef: "browser://artifact-001",
    truncated: false,
  }
  const login: BrowserLoginInput = {
    credentialRef: "credential:example",
    loginURL: "https://example.com/login",
    timeoutMs: 30_000,
  }

  expect(consoleMessage.level).toBe("error")
  expect(networkRequest.status).toBe(200)
  expect(request.method).toBe("GET")
  expect(response.bodyRef).toBe("browser://artifact-001")
  expect(login.credentialRef).toBe("credential:example")
})

test("Browser Protocol 暴露独立页面巡检批处理名称和输入类型", () => {
  const input: BrowserInspectBatchInput = {
    urls: ["http://localhost:3000/one", "http://localhost:3000/two"],
    includeAccessibility: true,
  }
  const result: BrowserInspectBatchResult = { status: "completed", elapsedMs: 0, items: [] }

  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_inspect_batch")
  expect(input.urls).toEqual(["http://localhost:3000/one", "http://localhost:3000/two"])
  expect(result.status).toBe("completed")
})

test("Browser observation 和 action 携带 revision 与安全关联字段", () => {
  const session: BrowserSession = {
    id: "browser_session_001",
    workspaceID: "workspace_001",
    ownerSessionID: "session_001",
    backend: "headless-local",
    status: "ready",
    createdAt: "2026-12-20T00:00:00.000Z",
  }
  const observation: BrowserObservation = {
    observationID: "observation_001",
    browserSessionID: session.id,
    pageID: "page_001",
    revision: 3,
    url: "http://localhost:3000/",
    title: "Demo",
    accessibilityTree: "button Submit",
    elementRefs: [{ ref: "@e1", role: "button", name: "Submit" }],
    occurredAt: "2026-12-20T00:00:01.000Z",
  }
  const action: BrowserAction = {
    type: "click",
    actionID: "action_001",
    pageID: observation.pageID,
    observationID: observation.observationID,
    revision: observation.revision,
    elementRef: "@e1",
    idempotencyKey: "click:observation_001:e1",
  }

  expect(session.ownerSessionID).toBe("session_001")
  expect(observation.elementRefs[0]).toMatchObject({ ref: "@e1", role: "button" })
  expect(action).toMatchObject({ type: "click", revision: 3, observationID: "observation_001" })
})

test("Browser Selection 区分 Passthrough 与 MCP-backed Normalized", () => {
  const passthrough: BrowserSelection = {
    mode: "passthrough",
    serverID: "browser-use",
    scope: { kind: "session", sessionID: "session_001" },
  }
  const normalized: BrowserSelection = {
    mode: "normalized",
    adapterID: "browser-use-mcp",
    serverID: "browser-use",
    scope: { kind: "global" },
  }

  expect(passthrough.mode).toBe("passthrough")
  expect(normalized.adapterID).toBe("browser-use-mcp")
  expect(normalized.serverID).toBe("browser-use")
})
