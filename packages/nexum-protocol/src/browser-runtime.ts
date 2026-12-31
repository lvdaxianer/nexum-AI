/** Nexum Browser Runtime 的厂商无关 Protocol 契约。 */

export const NEXUM_BROWSER_PROTOCOL_VERSION = "nexum.browser.v1" as const

export const NEXUM_BROWSER_BACKENDS = [
  "headed-local",
  "headless-local",
  "cdp-attach",
  "headless-remote",
] as const
export const NEXUM_BROWSER_ADAPTER_MODES = ["normalized", "passthrough"] as const

export const NEXUM_BROWSER_SESSION_STATUSES = ["starting", "ready", "closed", "failed"] as const
export const NEXUM_BROWSER_PAGE_STATUSES = ["loading", "ready", "closed", "failed"] as const
export const NEXUM_BROWSER_ACTION_TYPES = ["navigate", "click", "fill", "press", "scroll", "wait", "screenshot"] as const
export const NEXUM_BROWSER_ACTION_STATUSES = ["completed", "failed", "cancelled", "timed_out"] as const
export const NEXUM_BROWSER_DIAGNOSTIC_KINDS = ["console", "network", "dom", "accessibility", "screenshot", "trace", "metrics"] as const
export const NEXUM_BROWSER_REQUEST_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const
export const NEXUM_BROWSER_LOGIN_STATUSES = ["authenticated", "needs_user_action", "failed"] as const
export const NEXUM_BROWSER_LIMITS = {
  diagnosticItems: 500,
  diagnosticTextBytes: 8 * 1024,
  requestBodyBytes: 64 * 1024,
  requestTimeoutMs: 30_000,
  inspectBatchItems: 32,
  inspectBatchURLLength: 2_048,
} as const
export const NEXUM_BROWSER_TOOL_NAMES = [
  "browser_snapshot",
  "browser_inspect_batch",
  "browser_navigate",
  "browser_click",
  "browser_fill",
  "browser_press",
  "browser_scroll",
  "browser_wait",
  "browser_screenshot",
  "browser_console_messages",
  "browser_network_requests",
  "browser_request",
  "browser_login",
] as const
export const NEXUM_BROWSER_CAPABILITIES = [
  "browser.session.create",
  "browser.session.close",
  "browser.page.create",
  "browser.page.close",
  "browser.observe",
  "browser.navigate",
  "browser.click",
  "browser.fill",
  "browser.press",
  "browser.scroll",
  "browser.wait",
  "browser.screenshot",
  "browser.dom",
  "browser.accessibility",
  "browser.console",
  "browser.network",
  "browser.console.read",
  "browser.network.read",
  "browser.request",
  "browser.auth.login",
  "browser.profile.status",
  "browser.profile.clear",
  "browser.trace",
  "browser.metrics",
] as const
export const NEXUM_BROWSER_ERROR_CODES = [
  "browser_invalid_request",
  "browser_session_not_found",
  "browser_page_not_found",
  "browser_ownership_denied",
  "browser_backend_unavailable",
  "browser_adapter_not_found",
  "browser_adapter_conflict",
  "browser_adapter_unavailable",
  "browser_adapter_mode_unsupported",
  "browser_unsupported_capability",
  "browser_observation_stale",
  "browser_element_not_found",
  "browser_action_timeout",
  "browser_navigation_denied",
  "browser_profile_denied",
  "browser_artifact_limit_exceeded",
  "browser_closed",
  "browser_duplicate_action",
  "browser_upstream_failed",
  "browser_request_denied",
  "browser_sensitive_data_denied",
  "browser_credential_not_configured",
  "browser_auth_required",
  "browser_profile_scope_denied",
  "browser_response_limit_exceeded",
] as const
export const NEXUM_BROWSER_EVENT_TYPES = [
  "browser.session.created",
  "browser.session.closed",
  "browser.page.created",
  "browser.page.navigated",
  "browser.page.closed",
  "browser.page.observed",
  "browser.action.started",
  "browser.action.completed",
  "browser.action.failed",
  "browser.console.message",
  "browser.console.error",
  "browser.network.request",
  "browser.network.failed",
  "browser.screenshot.created",
  "browser.dom.created",
  "browser.accessibility.created",
  "browser.trace.created",
  "browser.metrics.created",
] as const

export type BrowserBackend = (typeof NEXUM_BROWSER_BACKENDS)[number]
export type BrowserAdapterMode = (typeof NEXUM_BROWSER_ADAPTER_MODES)[number]
export type BrowserAdapterStatus = "available" | "unavailable"
export type BrowserSessionStatus = (typeof NEXUM_BROWSER_SESSION_STATUSES)[number]
export type BrowserPageStatus = (typeof NEXUM_BROWSER_PAGE_STATUSES)[number]
export type BrowserActionType = (typeof NEXUM_BROWSER_ACTION_TYPES)[number]
export type BrowserActionStatus = (typeof NEXUM_BROWSER_ACTION_STATUSES)[number]
export type BrowserDiagnosticKind = (typeof NEXUM_BROWSER_DIAGNOSTIC_KINDS)[number]
export type BrowserRequestMethod = (typeof NEXUM_BROWSER_REQUEST_METHODS)[number]
export type BrowserLoginStatus = (typeof NEXUM_BROWSER_LOGIN_STATUSES)[number]
export type BrowserToolName = (typeof NEXUM_BROWSER_TOOL_NAMES)[number]
export type BrowserCapability = (typeof NEXUM_BROWSER_CAPABILITIES)[number]
export type BrowserErrorCode = (typeof NEXUM_BROWSER_ERROR_CODES)[number]
export type BrowserEventType = (typeof NEXUM_BROWSER_EVENT_TYPES)[number]

export type BrowserSession = {
  readonly id: string
  readonly workspaceID: string
  readonly ownerSessionID?: string
  readonly backend: BrowserBackend
  readonly profileID?: string
  readonly capabilities?: readonly BrowserCapability[]
  readonly status: BrowserSessionStatus
  readonly createdAt: string
}

export type BrowserAdapterDescriptor = {
  readonly adapterID: string
  readonly name: string
  readonly status: BrowserAdapterStatus
  readonly modes: readonly BrowserAdapterMode[]
  readonly capabilities: readonly BrowserCapability[]
}

export type BrowserAdapterSelection = {
  readonly adapterID: string
  readonly mode: BrowserAdapterMode
  readonly serverID?: string
  readonly scope?: BrowserMcpScope
  readonly allowAutoFallback?: boolean
}

export type BrowserMcpScope =
  | { readonly kind: "global" }
  | { readonly kind: "session"; readonly sessionID: string }

export type BrowserSelection =
  | { readonly mode: "passthrough"; readonly serverID: string; readonly scope?: BrowserMcpScope }
  | (BrowserAdapterSelection & { readonly mode: "normalized" })

export type BrowserPage = {
  readonly id: string
  readonly browserSessionID: string
  readonly url: string
  readonly title?: string
  readonly status: BrowserPageStatus
  readonly createdAt: string
}

export type BrowserElementRef = {
  readonly ref: string
  readonly role?: string
  readonly name?: string
  readonly text?: string
  readonly selector?: string
  readonly bounds?: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
}

export type BrowserObservation = {
  readonly observationID: string
  readonly browserSessionID: string
  readonly pageID: string
  readonly revision: number
  readonly url: string
  readonly title?: string
  readonly accessibilityTree?: string
  readonly domRef?: string
  readonly screenshotRef?: string
  readonly elementRefs: readonly BrowserElementRef[]
  readonly occurredAt: string
  readonly expiresAt?: string
}

export type BrowserInspectBatchInput = {
  readonly urls: readonly string[]
  readonly includeDOM?: boolean
  readonly includeAccessibility?: boolean
  readonly includeScreenshot?: boolean
}

export type BrowserInspectBatchItemStatus = "completed" | "failed" | "pending"

export type BrowserInspectBatchItemResult = {
  readonly url: string
  readonly status: BrowserInspectBatchItemStatus
  readonly elapsedMs: number
  readonly attempts: number
  readonly observation?: BrowserObservation
  readonly error?: string
}

export type BrowserInspectBatchResult = {
  readonly status: "completed" | "partial" | "failed"
  readonly elapsedMs: number
  readonly items: readonly BrowserInspectBatchItemResult[]
}

export type BrowserWaitCondition =
  | { readonly type: "text"; readonly value: string }
  | { readonly type: "selector"; readonly value: string }
  | { readonly type: "url"; readonly value: string }
  | { readonly type: "load" }

type BrowserActionBase = {
  readonly actionID: string
  readonly pageID: string
  readonly idempotencyKey?: string
  readonly timeoutMs?: number
}

type BrowserObservationActionBase = BrowserActionBase & {
  readonly observationID: string
  readonly revision: number
}

export type BrowserAction =
  | (BrowserActionBase & { readonly type: "navigate"; readonly url: string; readonly expectedUrl?: string })
  | (BrowserObservationActionBase & { readonly type: "click"; readonly elementRef: string })
  | (BrowserObservationActionBase & { readonly type: "fill"; readonly elementRef: string; readonly value: string })
  | (BrowserObservationActionBase & { readonly type: "press"; readonly elementRef?: string; readonly key: string })
  | (BrowserObservationActionBase & { readonly type: "scroll"; readonly direction: "up" | "down"; readonly amount?: number })
  | (BrowserObservationActionBase & { readonly type: "wait"; readonly condition: BrowserWaitCondition })
  | (BrowserActionBase & { readonly type: "screenshot"; readonly fullPage?: boolean })

export type BrowserActionError = {
  readonly code: BrowserErrorCode
  readonly message: string
  readonly retryable: boolean
}

export type BrowserActionResult = {
  readonly actionID: string
  readonly pageID: string
  readonly status: BrowserActionStatus
  readonly observation?: BrowserObservation
  readonly screenshotRef?: string
  readonly error?: BrowserActionError
  readonly completedAt: string
}

export type BrowserArtifact = {
  readonly id: string
  readonly browserSessionID: string
  readonly pageID?: string
  readonly kind: "screenshot" | "dom" | "accessibility" | "console" | "network" | "trace" | "metrics"
  readonly mediaType: string
  readonly contentRef: string
  readonly digest?: string
  readonly byteLength?: number
  readonly summary?: string
  readonly createdAt: string
}

export type BrowserDiagnostic = {
  readonly kind: BrowserDiagnosticKind
  readonly level?: "debug" | "info" | "warning" | "error"
  readonly message?: string
  readonly artifact?: BrowserArtifact
  readonly metadata?: Readonly<Record<string, string | number | boolean | null>>
}

export type BrowserConsoleMessage = {
  readonly level: "debug" | "info" | "warning" | "error"
  readonly text: string
  readonly timestamp: string
  readonly source?: string
}

export type BrowserNetworkRequest = {
  readonly requestID: string
  readonly url: string
  readonly method: string
  readonly status?: number
  readonly resourceType?: string
  readonly durationMs?: number
  readonly failed?: boolean
  readonly failureReason?: string
}

export type BrowserRequestInput = {
  readonly url: string
  readonly method: BrowserRequestMethod
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: string
  readonly timeoutMs?: number
}

export type BrowserRequestResult = {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  readonly bodyRef?: string
  readonly truncated: boolean
}

export type BrowserLoginInput = {
  readonly credentialRef: string
  readonly loginURL?: string
  readonly timeoutMs?: number
}

export type BrowserLoginResult = {
  readonly status: BrowserLoginStatus
}

export type BrowserEventBase = {
  readonly eventID: string
  readonly sequence: number
  readonly occurredAt: string
  readonly browserSessionID: string
  readonly workspaceID: string
  readonly ownerSessionID?: string
  readonly pageID?: string
  readonly taskID?: string
  readonly dispatchID?: string
  readonly correlationID?: string
  readonly traceId?: string
}

export type BrowserSessionEvent = BrowserEventBase & {
  readonly type: "browser.session.created" | "browser.session.closed"
  readonly data: { readonly backend: BrowserBackend; readonly status: BrowserSessionStatus }
}

export type BrowserPageEvent = BrowserEventBase & {
  readonly type: "browser.page.created" | "browser.page.navigated" | "browser.page.closed"
  readonly data: { readonly url: string; readonly title?: string; readonly status: BrowserPageStatus }
}

export type BrowserObservationEvent = BrowserEventBase & {
  readonly type: "browser.page.observed"
  readonly data: { readonly observationID: string; readonly revision: number; readonly url: string; readonly elementCount: number; readonly screenshotRef?: string; readonly domRef?: string }
}

export type BrowserActionEvent = BrowserEventBase & {
  readonly type: "browser.action.started" | "browser.action.completed" | "browser.action.failed"
  readonly data: { readonly actionID: string; readonly actionType: BrowserActionType; readonly status?: BrowserActionStatus; readonly errorCode?: BrowserErrorCode }
}

export type BrowserDiagnosticEvent = BrowserEventBase & {
  readonly type: Exclude<BrowserEventType, "browser.session.created" | "browser.session.closed" | "browser.page.created" | "browser.page.navigated" | "browser.page.closed" | "browser.page.observed" | "browser.action.started" | "browser.action.completed" | "browser.action.failed">
  readonly data: BrowserDiagnostic
}

export type BrowserEvent = BrowserSessionEvent | BrowserPageEvent | BrowserObservationEvent | BrowserActionEvent | BrowserDiagnosticEvent

export type BrowserSessionCreateInput = {
  readonly workspaceID: string
  readonly ownerSessionID?: string
  readonly backend: BrowserBackend
  readonly profileID?: string
  readonly requestedCapabilities?: readonly BrowserCapability[]
}

export type BrowserPageCreateInput = {
  readonly url?: string
  readonly title?: string
}

export type BrowserObserveInput = {
  readonly includeDOM?: boolean
  readonly includeAccessibility?: boolean
  readonly includeScreenshot?: boolean
}

export type BrowserDiagnosticInput = {
  readonly kinds: readonly BrowserDiagnosticKind[]
  readonly durationMs?: number
  readonly maxBytes?: number
}

export type BrowserBackendDescriptor = {
  readonly backend: BrowserBackend
  readonly status: "available" | "unavailable"
  readonly capabilities: readonly BrowserCapability[]
  readonly headed: boolean
}
