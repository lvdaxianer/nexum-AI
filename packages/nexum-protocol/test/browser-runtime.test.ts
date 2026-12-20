import { expect, test } from "bun:test"
import {
  NEXUM_BROWSER_ACTION_TYPES,
  NEXUM_BROWSER_BACKENDS,
  NEXUM_BROWSER_CAPABILITIES,
  NEXUM_BROWSER_ERROR_CODES,
  NEXUM_BROWSER_EVENT_TYPES,
  NEXUM_BROWSER_TOOL_NAMES,
  type BrowserAction,
  type BrowserObservation,
  type BrowserSession,
} from "../src/index.ts"

test("Browser Protocol 暴露统一 backend、capability、tool 和 event 枚举", () => {
  expect(NEXUM_BROWSER_BACKENDS).toEqual(["headed-local", "headless-local", "cdp-attach", "headless-remote"])
  expect(NEXUM_BROWSER_CAPABILITIES).toContain("browser.observe")
  expect(NEXUM_BROWSER_TOOL_NAMES).toContain("browser_screenshot")
  expect(NEXUM_BROWSER_ACTION_TYPES).toContain("wait")
  expect(NEXUM_BROWSER_EVENT_TYPES).toContain("browser.console.error")
  expect(NEXUM_BROWSER_ERROR_CODES).toContain("browser_observation_stale")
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
