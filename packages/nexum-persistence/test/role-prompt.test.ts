import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { loadNexumDefaultRolePrompt } from "@nexum/core"
import { createFileRolePromptStore, createNexumRolePromptStore } from "../src/role-prompt.ts"

test("memory and file role prompt stores load the external default prompt", async () => {
  const expected = await loadNexumDefaultRolePrompt()
  const memory = createNexumRolePromptStore()
  const directory = await mkdtemp(join(import.meta.dir, ".role-prompt-"))

  try {
    const file = createFileRolePromptStore({ filePath: join(directory, "role-prompt.json") })

    await expect(memory.get()).resolves.toMatchObject({ prompt: expected, source: "default" })
    await expect(file.get()).resolves.toMatchObject({ prompt: expected, source: "default" })

    await memory.update("自定义内存提示词")
    await file.update("自定义文件提示词")
    await expect(memory.reset()).resolves.toMatchObject({ prompt: expected, source: "default" })
    await expect(file.reset()).resolves.toMatchObject({ prompt: expected, source: "default" })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
