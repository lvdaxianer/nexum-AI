import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { expect, test } from "bun:test"
import {
  NEXUM_PRODUCT_CONTEXT,
  createNexumPromptProfile,
  loadNexumLanguagePrompt,
  loadNexumProductContext,
} from "../src/index.ts"
import { loadNexumPromptResource, renderNexumPromptTemplate } from "../src/prompt-resources.ts"

test("loads and trims a prompt resource, then renders its placeholders", async () => {
  const directory = await mkdtemp(join(import.meta.dir, ".prompt-resources-"))
  const resource = join(directory, "prompt.txt")

  try {
    await Bun.write(resource, "  计划 Session: {{sessionID}}  \n")
    const template = await loadNexumPromptResource(pathToFileURL(resource), "fallback")

    expect(template).toBe("计划 Session: {{sessionID}}")
    expect(renderNexumPromptTemplate(template, { sessionID: "session-001" })).toBe("计划 Session: session-001")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("uses a non-empty fallback for missing or empty resources", async () => {
  const directory = await mkdtemp(join(import.meta.dir, ".prompt-resources-"))
  const emptyResource = join(directory, "empty.txt")

  try {
    await Bun.write(emptyResource, " \n")
    await expect(loadNexumPromptResource(pathToFileURL(emptyResource), "fallback")).resolves.toBe("fallback")
    await expect(loadNexumPromptResource(pathToFileURL(join(directory, "missing.txt")), "fallback")).resolves.toBe("fallback")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("loads product and locale prompts from their independent resources", async () => {
  await expect(loadNexumProductContext()).resolves.toBe(NEXUM_PRODUCT_CONTEXT)
  await expect(loadNexumLanguagePrompt("en-US")).resolves.toBe(createNexumPromptProfile("en-US").systemPrompt)
})
