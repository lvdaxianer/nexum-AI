import { expect, test } from "bun:test"
import { NEXUM_AGENT_PROTOCOL_VERSION, type AgentDescriptor } from "@nexum/protocol"
import {
  createNexumAgentRegistry,
  type NexumAgentAdapter,
} from "../src/index.ts"

function adapter(id: string, status: AgentDescriptor["status"] = "available"): NexumAgentAdapter {
  return {
    descriptor: {
      id,
      displayName: `${id} agent`,
      adapterID: id,
      protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
      roles: ["coder"],
      capabilities: ["text", "streaming", "code_edit"],
      status,
      authRef: `secret://${id}/default`,
    },
  }
}

test("注册并显式解析可用 Agent，同时提供安全目录", () => {
  const codex = adapter("codex-local")
  const registry = createNexumAgentRegistry({ adapters: [codex] })

  expect(registry.resolve("codex-local")).toBe(codex)
  expect(registry.getDescriptor("codex-local")).toEqual(codex.descriptor)
  expect(registry.list()).toEqual([codex.descriptor])
})

test("未知 Agent、禁用 Agent 和不可用 Agent 使用稳定错误码", () => {
  const registry = createNexumAgentRegistry({
    adapters: [adapter("disabled-agent", "disabled"), adapter("offline-agent", "unavailable")],
  })

  expect(() => registry.resolve("missing-agent")).toThrow(expect.objectContaining({ code: "unknown_agent" }))
  expect(() => registry.resolve("disabled-agent")).toThrow(expect.objectContaining({ code: "disabled_agent" }))
  expect(() => registry.resolve("offline-agent")).toThrow(expect.objectContaining({ code: "unavailable_agent" }))
  expect(registry.list().map((item) => item.id)).toEqual(["disabled-agent", "offline-agent"])
})

test("更新 Agent 状态后目录与解析结果保持一致", () => {
  const registry = createNexumAgentRegistry({ adapters: [adapter("remote-agent")] })

  expect(registry.updateStatus("remote-agent", "degraded")).toMatchObject({ status: "degraded" })
  expect(registry.getDescriptor("remote-agent")?.status).toBe("degraded")

  registry.updateStatus("remote-agent", "disabled")
  expect(() => registry.resolve("remote-agent")).toThrow(expect.objectContaining({ code: "disabled_agent" }))
})

test("更新 Agent 能力快照并禁用后不能解析，重新启用后恢复解析", () => {
  const codex = adapter("remote-agent")
  const registry = createNexumAgentRegistry({ adapters: [codex] })

  expect(registry.update("remote-agent", { capabilities: ["text", "plan"] })).toMatchObject({
    capabilities: ["text", "plan"],
  })
  registry.update("remote-agent", { status: "disabled" })
  expect(() => registry.resolve("remote-agent")).toThrow(expect.objectContaining({ code: "disabled_agent" }))
  registry.update("remote-agent", { status: "available" })
  expect(registry.resolve("remote-agent").descriptor.capabilities).toEqual(["text", "plan"])
})

test("拒绝重复 Agent、协议不匹配和凭证字段泄漏", () => {
  expect(() => createNexumAgentRegistry({ adapters: [adapter("duplicate"), adapter("duplicate")] })).toThrow(
    expect.objectContaining({ code: "duplicate_agent" }),
  )

  const mismatched = {
    ...adapter("mismatched"),
    descriptor: { ...adapter("mismatched").descriptor, protocolVersion: "nexum.agent.v0" },
  } as unknown as NexumAgentAdapter
  expect(() => createNexumAgentRegistry({ adapters: [mismatched] })).toThrow(
    expect.objectContaining({ code: "protocol_mismatch" }),
  )

  const unsafe = {
    ...adapter("unsafe"),
    descriptor: { ...adapter("unsafe").descriptor, credential: "secret-value" },
  } as unknown as NexumAgentAdapter
  expect(() => createNexumAgentRegistry({ adapters: [unsafe] })).toThrow(
    expect.objectContaining({ code: "invalid_agent" }),
  )
})
