import { expect, test } from "bun:test"
import { createNexumWorkbenchPluginRegistry, NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS } from "../src/plugin-config.ts"

test("does not register automatic requirement orchestration in the default workbench", async () => {
  const registry = createNexumWorkbenchPluginRegistry([])

  await expect(registry.list()).resolves.toEqual([])
  expect(NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS).toEqual([])
})
