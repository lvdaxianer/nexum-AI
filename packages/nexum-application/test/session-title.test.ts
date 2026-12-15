import { expect, test } from "bun:test"
import type { ModelPort } from "@nexum/core"
import { createNexumSessionTitleGenerator } from "../src/session-title.ts"

test("generates a bounded one-line Session title from model text", async () => {
  const inputs: string[] = []
  const model: ModelPort = {
    async *prompt(input) {
      inputs.push(JSON.stringify(input))
      yield { type: "text", content: "\"用户权限\\n管理\"" }
      yield { type: "completed" }
    },
  }

  const generator = createNexumSessionTitleGenerator({ model })
  const title = await generator.generate({ sessionID: "session_001", text: "帮我检查权限配置" })

  const template = await Bun.file(new URL("../src/prompts/session-title.txt", import.meta.url)).text()
  expect(title).toBe("用户权限管理")
  expect(inputs[0]).toContain(template.trim())
  expect(inputs[0]).toContain("帮我检查权限配置")
  expect(inputs[0]).toContain("session_001")
})

test("rejects empty and overlong generated titles", async () => {
  const models: ModelPort[] = [
    { async *prompt() { yield { type: "text", content: "  \n  " } } },
    { async *prompt() { yield { type: "text", content: "一".repeat(41) } } },
  ]

  for (const model of models) {
    const title = await createNexumSessionTitleGenerator({ model }).generate({ sessionID: "session_001", text: "任务" })
    expect(title).toBeUndefined()
  }
})
