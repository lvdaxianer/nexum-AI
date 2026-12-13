import { expect, test } from "bun:test"
import { createChatCompletionsProtocol as rootChatCompletions } from "../src/index.ts"
import { createChatCompletionsProtocol } from "../src/model-adapters/chat-completions.ts"
import { createMessagesProtocol } from "../src/model-adapters/messages.ts"
import { createNexumProtocolProviderCatalog } from "../src/model-adapters/provider-catalog.ts"
import { createNexumOfficialProviderCatalog } from "../src/model-adapters/provider-catalog.ts"
import { createNexumProtocolProviderCatalog as rootProviderCatalog } from "../src/index.ts"
import { listNexumOfficialProviderProfiles } from "../src/model-adapters/providers.ts"

test("exposes protocol implementations through model-adapters subpaths", () => {
  expect(createChatCompletionsProtocol).toBe(rootChatCompletions)
  expect(createMessagesProtocol).toBeFunction()
  expect(createNexumProtocolProviderCatalog).toBe(rootProviderCatalog)
  expect(createNexumOfficialProviderCatalog).toBeFunction()
  expect(listNexumOfficialProviderProfiles()).toHaveLength(4)
})

test("publishes model-adapters package exports without adding a package", async () => {
  const manifest = (await Bun.file(new URL("../package.json", import.meta.url)).json()) as {
    exports?: Record<string, string>
  }

  expect(manifest.exports).toMatchObject({
    "./model-adapters": "./src/model-adapters/index.ts",
    "./model-adapters/chat-completions": "./src/model-adapters/chat-completions.ts",
    "./model-adapters/messages": "./src/model-adapters/messages.ts",
    "./model-adapters/provider-catalog": "./src/model-adapters/provider-catalog.ts",
    "./model-adapters/providers": "./src/model-adapters/providers.ts",
    "./model-adapters/responses": "./src/model-adapters/responses.ts",
  })
})
