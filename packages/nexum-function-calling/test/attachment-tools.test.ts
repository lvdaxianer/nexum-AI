import { expect, test } from "bun:test"
import { createAttachmentTools } from "../src/attachment.ts"
import type { AttachmentDataSourcePort } from "../src/ports.ts"

const resource = { attachmentID: "attachment-1", name: "资料.csv", mime: "text/csv", sizeBytes: 12, status: "ready" }
const port: AttachmentDataSourcePort = {
  list: async () => [resource],
  status: async () => resource,
  search: async () => [{ attachmentID: resource.attachmentID, locator: "row:2", snippet: "张三" }],
  read: async () => ({ attachmentID: resource.attachmentID, offset: 0, content: "姓名,金额", eof: true }),
}

test("exposes attachment tools as a readonly group", () => {
  const group = createAttachmentTools(port)

  expect(group.group.id).toBe("attachment.readonly")
  expect(group.group.safety).toBe("readonly")
  expect(group.tools.map((tool) => tool.definition.id)).toEqual(["attachment_list", "attachment_status", "attachment_search", "attachment_read"])
})

test("reads attachments through an abstract port and cites the resource", async () => {
  const tool = createAttachmentTools(port).tools.find((item) => item.definition.id === "attachment_read")!
  const result = await tool.execute({ invocationID: "invoke-1", toolID: "attachment_read", sessionID: "session-a", input: { attachmentID: "attachment-1" } })

  expect(result).toMatchObject({ status: "succeeded", output: { result: { content: "姓名,金额" } } })
  expect(result.status === "succeeded" && result.citations).toEqual([{ source: { kind: "attachment", id: "attachment-1" } }])
})
