import { expect, test } from "bun:test"
import { createInMemorySessionToolBindingStore } from "@nexum/persistence"
import { createNexumSessionToolRuntime } from "@nexum/application"
import {
  createNexumTestFunctionCallingToolGroups,
  installNexumTestFunctionCallingTools,
  NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS,
} from "../src/function-calling-tools.ts"

function createRuntime() {
  return createNexumSessionToolRuntime({
    registry: {
      async list() { return [] },
      async get() { return undefined },
      async register() { throw new Error("unused") },
      async refresh() {},
      async unregister() {},
      async remove() {},
    },
    store: createInMemorySessionToolBindingStore(),
    globalTool: { async execute() { return { ok: true, output: "global" } } },
  })
}

test("test runtime injects every built-in Function Calling Tool Group by default", async () => {
  const runtime = createRuntime()
  installNexumTestFunctionCallingTools(runtime)

  expect(NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS.map((registration) => registration.group.id)).toEqual([
    "attachment.readonly",
    "dataset.csv",
    "dataset.json",
    "document.readonly",
    "filesystem",
    "browser.readonly",
    "shell",
    "orchestration",
  ])
  const expectedNames = NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS.flatMap((registration) => registration.group.tools.map((tool) => tool.id))
  const first = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })
  const second = await runtime.resolveCatalog({ sessionID: "session-b", globalDefinitions: [] })

  expect(first.definitions.map((definition) => definition.name)).toEqual(expectedNames)
  expect(second.definitions.map((definition) => definition.name)).toEqual(expectedNames)
  expect(new Set(expectedNames).size).toBe(expectedNames.length)
})

test("test runtime can inject a configured attachment data source", async () => {
  const runtime = createRuntime()
  const attachment = {
    attachmentID: "attachment-1",
    name: "notes.txt",
    mime: "text/plain",
    sizeBytes: 5,
    status: "ready",
  }
  const groups = createNexumTestFunctionCallingToolGroups({
    attachment: {
      list: async () => [attachment],
      status: async () => attachment,
      search: async () => [],
      read: async () => ({ attachmentID: attachment.attachmentID, offset: 0, content: "hello", eof: true }),
    },
  })
  installNexumTestFunctionCallingTools(runtime, groups)

  await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })
  const result = await runtime.port.execute({ sessionID: "session-a", toolName: "attachment_list", input: {} })

  expect(result.ok).toBe(true)
  expect(result.output).toContain('"attachmentID":"attachment-1"')
})

test("dynamic attachment visibility is resolved per Session", async () => {
  const runtime = createRuntime()
  const groups = createNexumTestFunctionCallingToolGroups()
  installNexumTestFunctionCallingTools(runtime, groups, { dynamicAttachments: true })

  const withoutAttachment = await runtime.resolveCatalog({ sessionID: "session-a", globalDefinitions: [] })
  const csv = await runtime.resolveCatalog({
    sessionID: "session-b",
    globalDefinitions: [],
    attachmentResources: [{ attachmentID: "csv-1", name: "data.csv", mime: "text/csv", sizeBytes: 10, status: "ready" }],
  })
  const pdf = await runtime.resolveCatalog({
    sessionID: "session-c",
    globalDefinitions: [],
    attachmentResources: [{ attachmentID: "pdf-1", name: "report.pdf", mime: "application/pdf", sizeBytes: 10, status: "ready" }],
  })

  expect(withoutAttachment.definitions.map((definition) => definition.name)).not.toContain("csv_inspect")
  expect(withoutAttachment.definitions.map((definition) => definition.name)).not.toContain("document_inspect")
  expect(withoutAttachment.definitions.map((definition) => definition.name)).toContain("filesystem_read")
  const hiddenCall = await runtime.port.execute({ sessionID: "session-a", toolName: "csv_inspect", input: { attachmentID: "csv-1" } })
  expect(hiddenCall).toMatchObject({ ok: false, errorCode: "tool_failed", status: "failed" })
  expect(csv.definitions.map((definition) => definition.name)).toContain("csv_inspect")
  expect(csv.definitions.map((definition) => definition.name)).not.toContain("document_inspect")
  expect(pdf.definitions.map((definition) => definition.name)).toContain("document_inspect")
  expect(pdf.definitions.map((definition) => definition.name)).not.toContain("csv_inspect")
})
