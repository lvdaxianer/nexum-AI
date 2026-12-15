import { expect, test } from "bun:test"
import {
  NexumAttachmentInterpretationError,
  createNexumAttachmentInterpreter,
  type ModelPort,
} from "../src/index.ts"

const image = { name: "screen.png", mime: "image/png" as const, base64: "AQIDBA==" }

test("interprets images with an untrusted boundary and returns safe summaries", async () => {
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  const model: ModelPort = {
    async *prompt(input) {
      prompts.push(input)
      yield { type: "text", content: "图片中有" }
      yield { type: "text", content: "一块屏幕" }
      yield { type: "completed" }
    },
  }

  const result = await createNexumAttachmentInterpreter({ model }).interpret({
    sessionID: "session-image",
    text: "请描述图片",
    attachments: [image],
  })

  const template = await Bun.file(new URL("../src/prompts/attachment-interpretation.txt", import.meta.url)).text()
  expect(prompts[0]?.text).toBe(template.trim().replace("{{userQuestion}}", "请描述图片"))
  expect(prompts[0]?.attachments).toEqual([image])
  expect(prompts[0]?.tools).toBeUndefined()
  expect(result).toEqual({
    text: "图片中有一块屏幕",
    attachmentSummaries: [{ name: "screen.png", mime: "image/png", kind: "image", status: "parsed" }],
  })
  expect(JSON.stringify(result)).not.toContain(image.base64)
})

test("fails when the multimodal model produces no text", async () => {
  const model: ModelPort = {
    async *prompt() {
      yield { type: "completed" }
    },
  }

  await expect(
    createNexumAttachmentInterpreter({ model }).interpret({
      sessionID: "session-image",
      text: "请描述图片",
      attachments: [image],
    }),
  ).rejects.toMatchObject({
    code: "attachment_interpretation_failed",
  } satisfies Partial<NexumAttachmentInterpretationError>)
})
