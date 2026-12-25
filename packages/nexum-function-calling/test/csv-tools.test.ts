import { expect, test } from "bun:test"
import { createCsvTools } from "../src/csv.ts"
import type { CsvDataSourcePort } from "../src/ports.ts"

const source = { sessionID: "session-a", attachmentID: "attachment-1", name: "sales.csv", mime: "text/csv", sizeBytes: 42 }

const port: CsvDataSourcePort = {
  inspect: async () => ({ source, columns: [{ name: "amount", type: "number", nullable: false }], sample: [], truncated: false }),
  sample: async () => ({ source, rows: [], truncated: false }),
  query: async () => ({ source, rows: [{ rowNumber: 2, values: { amount: "120" } }], truncated: false }),
  aggregate: async () => ({ source, groups: [] }),
}

const invocation = {
  invocationID: "invoke-1",
  toolID: "csv_query",
  sessionID: "session-a",
  input: { attachmentID: "attachment-1", columns: ["amount"], filters: [{ column: "amount", operator: "gte", value: 100 }], limit: 1 },
}

test("publishes the CSV group with bounded structured operations", () => {
  const group = createCsvTools(port)

  expect(group.group.id).toBe("dataset.csv")
  expect(group.group.safety).toBe("readonly")
  expect(group.tools.map((tool) => tool.definition.id)).toEqual(["csv_inspect", "csv_sample", "csv_query", "csv_aggregate"])
  expect(group.tools.find((tool) => tool.definition.id === "csv_query")?.definition.inputSchema).not.toHaveProperty("sql")
})

test("validates structured filters and returns attachment citations", async () => {
  const group = createCsvTools(port)
  const tool = group.tools.find((item) => item.definition.id === "csv_query")!

  const result = await tool.execute(invocation)

  expect(result).toMatchObject({ status: "succeeded", output: { result: { rows: [{ rowNumber: 2 }] } } })
  expect(result.status === "succeeded" && result.citations).toEqual([{ source: { kind: "attachment", id: "attachment-1" }, label: "sales.csv" }])
})

test("rejects arbitrary SQL and reports an unconfigured port", async () => {
  const configured = createCsvTools(port).tools.find((item) => item.definition.id === "csv_query")!
  const invalid = await configured.execute({ ...invocation, input: { attachmentID: "attachment-1", sql: "select * from sales" } })
  expect(invalid).toMatchObject({ status: "failed", error: { code: "tool_invalid_input" } })

  const unavailable = await createCsvTools().tools[0]!.execute({ ...invocation, toolID: "csv_inspect", input: { attachmentID: "attachment-1" } })
  expect(unavailable).toMatchObject({ status: "failed", error: { code: "tool_configuration" } })
})
