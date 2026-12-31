import { expect, test } from "bun:test"
import { Nexum, NexumClientError } from "../src/index.ts"

test("保留 HTTP 结构化错误的错误码、类型、诊断和 traceId", async () => {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => Response.json(
      {
        errorCode: "NEXUM_MODEL_NETWORK_ERROR",
        message: "模型网络请求失败，请稍后重试",
        traceId: "trace_model_001",
        error: {
          code: "NEXUM_MODEL_NETWORK_ERROR",
          type: "network",
          message: "模型网络请求失败，请稍后重试",
          retryable: true,
          recoverable: true,
          recoveryAction: "retry",
          phase: "fetch",
          fingerprint: "nexum_1234abcd",
          diagnostics: { errorName: "TypeError", requestBytes: 456554, providerRequestID: "req_001" },
        },
        data: { body: "secret-request-body", stack: "secret-stack" },
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace_model_001" },
      },
      { status: 502 },
    ),
  })

  const failure = await captureFailure(() => client.capabilities())

  expect(failure.errorCode).toBe("NEXUM_MODEL_NETWORK_ERROR")
  expect(failure.code).toBe("NEXUM_MODEL_NETWORK_ERROR")
  expect(failure.error?.type).toBe("network")
  expect(failure.diagnostics).toEqual({ errorName: "TypeError", requestBytes: 456554, providerRequestID: "req_001", status: 502 })
  expect(failure.traceId).toBe("trace_model_001")
  expect(JSON.stringify(failure)).not.toContain("secret-request-body")
  expect(JSON.stringify(failure)).not.toContain("secret-stack")
})

test("为 HTML 错误页生成协议类型且不泄露响应正文", async () => {
  const failure = await requestFailure("text/html", "<html>Authorization: secret-token</html>")

  expect(failure.errorCode).toBe("NEXUM_HTTP_ERROR")
  expect(failure.error?.type).toBe("protocol")
  expect(failure.message).not.toContain("secret-token")
  expect(JSON.stringify(failure)).not.toContain("secret-token")
})

test("为纯文本和畸形 JSON 错误生成协议类型", async () => {
  const plainText = await requestFailure("text/plain", "raw body with password=secret")
  const malformedJson = await requestFailure("application/json", "{\"errorCode\":")

  expect(plainText.error?.type).toBe("protocol")
  expect(malformedJson.error?.type).toBe("protocol")
  expect(JSON.stringify(plainText)).not.toContain("password=secret")
  expect(JSON.stringify(malformedJson)).not.toContain("{\"errorCode\":")
})

async function requestFailure(contentType: string, body: string): Promise<NexumClientError> {
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response(body, { status: 502, headers: { "content-type": contentType } }),
  })
  return captureFailure(() => client.capabilities())
}

async function captureFailure(operation: () => Promise<unknown>): Promise<NexumClientError> {
  try {
    await operation()
  } catch (error) {
    if (error instanceof NexumClientError) return error
    throw error
  }
  throw new Error("预期请求失败")
}
