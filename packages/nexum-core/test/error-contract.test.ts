import { describe, expect, test } from "bun:test"
import { NexumModelError } from "../src/model.js"
import { isNexumErrorInfo, toNexumErrorInfo } from "../src/errors.js"

describe("Nexum error contract", () => {
  test("converts a model network error to safe structured information", () => {
    const error = toNexumErrorInfo(
      new NexumModelError("network_error", "authorization=secret should not leak", {
        phase: "fetch",
        errorName: "TypeError",
        requestBytes: 128,
        providerRequestID: "provider-request-123",
      }),
    )

    expect(error).toMatchObject({
      code: "NEXUM_MODEL_NETWORK_ERROR",
      type: "network",
      retryable: true,
      recoverable: true,
      phase: "fetch",
      diagnostics: {
        errorName: "TypeError",
        requestBytes: 128,
        providerRequestID: "provider-request-123",
      },
    })
    expect(error.message).not.toContain("authorization")
    expect(error.diagnostics).not.toHaveProperty("message")
  })

  test("keeps model authentication and timeout failures stable", () => {
    const authentication = toNexumErrorInfo(new NexumModelError("authentication_failed", "raw provider response"))
    const timeout = toNexumErrorInfo(new NexumModelError("timeout", "raw timeout details", { phase: "first-token" }))

    expect(authentication).toMatchObject({
      code: "NEXUM_MODEL_AUTHENTICATION_FAILED",
      type: "authentication",
      retryable: false,
      recoverable: false,
    })
    expect(timeout).toMatchObject({
      code: "NEXUM_MODEL_TIMEOUT",
      type: "timeout",
      retryable: true,
      recoverable: true,
      phase: "first-token",
    })
  })

  test("maps stable domain codes for MCP, Tool, Session, Persistence, HTTP and timeout failures", () => {
    const cases = [
      ["NEXUM_MCP_CONNECTION_ERROR", "mcp"],
      ["NEXUM_TOOL_TIMEOUT", "timeout"],
      ["NEXUM_TOOL_PERMISSION_DENIED", "permission"],
      ["NEXUM_SESSION_CANCELLED", "cancellation"],
      ["NEXUM_PERSISTENCE_ERROR", "persistence"],
      ["NEXUM_HTTP_ERROR", "http"],
      ["NEXUM_TIMEOUT", "timeout"],
    ] as const

    for (const [code, type] of cases) {
      expect(toNexumErrorInfo(new Error("private upstream details"), { code })).toMatchObject({ code, type })
    }
  })

  test("classifies an unknown Error as an internal error without public raw details", () => {
    const error = new Error("password=secret and stack=/private/path must not leak")
    const first = toNexumErrorInfo(error)
    const second = toNexumErrorInfo(error)

    expect(first).toMatchObject({
      code: "NEXUM_INTERNAL_ERROR",
      type: "internal",
      message: "系统内部错误，请稍后重试",
      retryable: false,
      recoverable: false,
    })
    expect(first.fingerprint).toBe(second.fingerprint)
    expect(JSON.stringify(first)).not.toContain("password")
    expect(JSON.stringify(first)).not.toContain("private/path")
    expect(JSON.stringify(first)).not.toContain("stack")
  })

  test("validates the complete structured error shape", () => {
    const error = toNexumErrorInfo(new Error("private details"))

    expect(isNexumErrorInfo(error)).toBe(true)
    expect(isNexumErrorInfo({ ...error, code: "UNSTABLE_ERROR" })).toBe(false)
  })

  test("round-trips an existing valid NexumErrorInfo without changing it", () => {
    const original = toNexumErrorInfo(new NexumModelError("network_error", "private details"), {
      traceId: "trace-123",
      requestId: "request-123",
    })

    expect(toNexumErrorInfo(original)).toBe(original)
  })

  test("maps every NexumRunError-like code to the existing stable failure code", () => {
    const cases = [
      ["transport", "NEXUM_TRANSPORT_ERROR", "network"],
      ["not_continuable", "NEXUM_RUN_NOT_CONTINUABLE", "session"],
      ["session_disconnected", "NEXUM_SESSION_DISCONNECTED", "session"],
      ["timeout", "NEXUM_RUN_TIMEOUT", "timeout"],
      ["cancelled", "NEXUM_RUN_CANCELLED", "cancellation"],
    ] as const

    for (const [runCode, code, type] of cases) {
      expect(toNexumErrorInfo({ code: runCode })).toMatchObject({ code, type })
    }
  })

  test("falls back safely when runtime context contains an invalid code", () => {
    expect(toNexumErrorInfo(new Error("private details"), { code: "NOT_A_NEXUM_CODE" as never })).toMatchObject({
      code: "NEXUM_INTERNAL_ERROR",
      type: "internal",
    })
  })

  test("falls back safely when a model error contains an invalid source code", () => {
    const error = new NexumModelError("invalid" as never, "private details")

    expect(toNexumErrorInfo(error)).toMatchObject({
      code: "NEXUM_INTERNAL_ERROR",
      type: "internal",
    })
  })

  test("only exposes identifier-shaped diagnostic strings", () => {
    const error = toNexumErrorInfo(new Error("private details"), {
      diagnostics: {
        errorName: "prompt text with spaces",
        providerCode: "Authorization: secret",
        providerRequestID: "request/with spaces",
      },
    })

    expect(error.diagnostics).toEqual({ errorName: "Error" })
  })

  test("rejects arrays, unknown diagnostic keys, invalid identifiers and policy mismatches", () => {
    const valid = toNexumErrorInfo(new Error("private details"), { traceId: "trace-123" })

    expect(isNexumErrorInfo([])).toBe(false)
    expect(isNexumErrorInfo({ ...valid, diagnostics: { ...valid.diagnostics, prompt: "secret" } })).toBe(false)
    expect(isNexumErrorInfo({ ...valid, traceId: "trace id" })).toBe(false)
    expect(isNexumErrorInfo({ ...valid, retryable: !valid.retryable })).toBe(false)
  })

  test("assigns a safe recovery action to every existing model error policy", () => {
    const cases = [
      ["not_configured", "NEXUM_MODEL_NOT_CONFIGURED", "model", false, false, "reconfigure"],
      ["authentication_failed", "NEXUM_MODEL_AUTHENTICATION_FAILED", "authentication", false, false, "reauthenticate"],
      ["network_error", "NEXUM_MODEL_NETWORK_ERROR", "network", true, true, "retry"],
      ["timeout", "NEXUM_MODEL_TIMEOUT", "timeout", true, true, "retry"],
      ["rate_limited", "NEXUM_MODEL_RATE_LIMITED", "rate_limit", true, true, "retry"],
      ["upstream_error", "NEXUM_MODEL_UPSTREAM_ERROR", "model", true, true, "retry"],
      ["invalid_request", "NEXUM_MODEL_INVALID_REQUEST", "validation", false, false, "reconfigure"],
      ["unavailable", "NEXUM_MODEL_UNAVAILABLE", "model", false, true, "reconfigure"],
      ["multimodal_unsupported", "NEXUM_MODEL_MULTIMODAL_UNSUPPORTED", "validation", false, false, "reconfigure"],
      ["context_overflow", "NEXUM_MODEL_CONTEXT_OVERFLOW", "validation", false, true, "reduce_input"],
      ["invalid_response", "NEXUM_MODEL_INVALID_RESPONSE", "model", true, true, "retry"],
    ] as const

    for (const [modelCode, code, type, retryable, recoverable, recoveryAction] of cases) {
      expect(toNexumErrorInfo(new NexumModelError(modelCode, "private details"))).toMatchObject({
        code,
        type,
        retryable,
        recoverable,
        recoveryAction,
      })
    }
  })

  test("falls back to the default phase for an invalid runtime phase", () => {
    const error = toNexumErrorInfo(new NexumModelError("network_error", "private details"), { phase: "not-a-phase" as never })

    expect(error.phase).toBe("unknown")
  })

  test("does not let an invalid runtime code override known model or legacy mappings", () => {
    const model = toNexumErrorInfo(new NexumModelError("timeout", "private details"), { code: "not-a-code" as never })
    const legacy = toNexumErrorInfo({ code: "transport" }, { code: "not-a-code" as never })

    expect(model.code).toBe("NEXUM_MODEL_TIMEOUT")
    expect(legacy.code).toBe("NEXUM_TRANSPORT_ERROR")
  })

  test("requires plain records with own fields for error information and diagnostics", () => {
    const valid = toNexumErrorInfo(new Error("private details"))
    const inheritedError = Object.create({ ...valid })
    const inheritedDiagnostics = Object.create({ ...valid.diagnostics })
    const errorWithInheritedDiagnostics = { ...valid, diagnostics: inheritedDiagnostics }

    expect(isNexumErrorInfo(inheritedError)).toBe(false)
    expect(isNexumErrorInfo(errorWithInheritedDiagnostics)).toBe(false)
  })

  test("keeps only integer HTTP statuses from 100 through 599", () => {
    const status99 = toNexumErrorInfo(new Error("private details"), { diagnostics: { status: 99 } })
    const status600 = toNexumErrorInfo(new Error("private details"), { diagnostics: { status: 600 } })
    const fractional = toNexumErrorInfo(new Error("private details"), { diagnostics: { status: 200.5 } })
    const valid = toNexumErrorInfo(new Error("private details"), { diagnostics: { status: 200 } })

    expect(status99.diagnostics).not.toHaveProperty("status")
    expect(status600.diagnostics).not.toHaveProperty("status")
    expect(fractional.diagnostics).not.toHaveProperty("status")
    expect(valid.diagnostics.status).toBe(200)
  })

  test("survives JSON serialization and remains a valid typed error", () => {
    const original = toNexumErrorInfo(new NexumModelError("network_error", "private details"), {
      diagnostics: { status: 503, providerCode: "upstream_error" },
      traceId: "trace-123",
    })
    const roundTripped = JSON.parse(JSON.stringify(original)) as unknown

    expect(isNexumErrorInfo(roundTripped)).toBe(true)
    const restored = toNexumErrorInfo(roundTripped)
    expect(restored).toEqual(roundTripped as typeof restored)
  })
})
