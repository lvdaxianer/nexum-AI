import { expect, test } from "bun:test"
import {
  createNexumToolFailure,
  createNexumToolSuccess,
  parseNexumToolDefinition,
  parseNexumToolGroup,
} from "../src/index.ts"
import type {
  NexumToolCitation,
  NexumToolDefinition,
  NexumToolGroup,
  NexumToolInvocation,
} from "../src/index.ts"

const definition: NexumToolDefinition = {
  id: "csv_inspect",
  version: "1.0.0",
  groupID: "dataset.csv",
  description: "查看 CSV 的列和有限样本",
  inputSchema: {
    type: "object",
    properties: { attachmentID: { type: "string" } },
    required: ["attachmentID"],
  },
  outputSchema: {
    type: "object",
    properties: { columns: { type: "array" } },
  },
  safety: "readonly",
  source: "builtin",
}

const group: NexumToolGroup = {
  id: "dataset.csv",
  version: "1.0.0",
  name: "CSV 数据集",
  description: "通过结构化请求分析 CSV",
  safety: "readonly",
  tools: [definition],
  requiredCapabilities: ["csv.read"],
}

test("Function Calling contracts serialize without runtime objects", () => {
  const invocation: NexumToolInvocation = {
    invocationID: "invoke_001",
    toolID: definition.id,
    sessionID: "session_001",
    input: { attachmentID: "attachment_001" },
    requestID: "request_001",
    traceID: "trace_001",
  }
  const citation: NexumToolCitation = {
    source: { kind: "attachment", id: "attachment_001" },
    locator: { kind: "row", value: 2 },
    label: "data.csv 第 2 行",
  }

  expect(JSON.parse(JSON.stringify({ definition, group, invocation, citation }))).toEqual({
    definition,
    group,
    invocation,
    citation,
  })
  expect(group.tools[0]?.safety).toBe("readonly")
})

test("Function Calling results expose stable caller-safe errors", () => {
  expect(createNexumToolFailure("tool_unavailable", "工具不可用")).toEqual({
    status: "failed",
    error: { code: "tool_unavailable", message: "工具不可用" },
  })
  expect(createNexumToolSuccess({ rows: [] }, [{
    source: { kind: "attachment", id: "attachment_001" },
  }])).toEqual({
    status: "succeeded",
    output: { rows: [] },
    citations: [{ source: { kind: "attachment", id: "attachment_001" } }],
  })
})

test("protocol parsers reject unknown safety levels and missing Tool IDs", () => {
  expect(() => parseNexumToolDefinition({ ...definition, safety: "unsafe" })).toThrow("invalid tool safety")
  expect(() => parseNexumToolDefinition({ ...definition, id: "" })).toThrow("tool id is required")
  expect(() => parseNexumToolGroup({ ...group, tools: [] })).toThrow("tool group must contain at least one tool")
})

test("protocol parsers preserve valid Tool and Group data", () => {
  expect(parseNexumToolDefinition(definition)).toEqual(definition)
  expect(parseNexumToolGroup(group)).toEqual(group)
})
