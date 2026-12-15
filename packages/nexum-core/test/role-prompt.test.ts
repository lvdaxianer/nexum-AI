import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { expect, test } from "bun:test"
import {
  NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK,
  loadNexumDefaultRolePrompt,
} from "../src/role-prompt.ts"

test("loads the default role prompt from the packaged text resource", async () => {
  const resource = await Bun.file(new URL("../src/prompts/default-role.txt", import.meta.url)).text()

  await expect(loadNexumDefaultRolePrompt()).resolves.toBe(resource.trim())
  expect(resource).toContain("## 一、角色")
  expect(resource).toContain("## 五、subAgent 协作要求")
  expect(resource).toContain("跨模块")
  expect(resource).toContain("主动考虑")
})

test("uses the fallback when the default role prompt resource cannot be read or is empty", async () => {
  const directory = await mkdtemp(join(import.meta.dir, ".role-prompt-"))
  const emptyResource = join(directory, "empty.txt")
  await Bun.write(emptyResource, "  \n")

  try {
    await expect(loadNexumDefaultRolePrompt(pathToFileURL(join(directory, "missing.txt")))).resolves.toBe(
      NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK,
    )
    await expect(loadNexumDefaultRolePrompt(pathToFileURL(emptyResource))).resolves.toBe(NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
