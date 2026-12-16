import { expect, test } from "bun:test"
import { createNexumWorkbenchPluginRegistry, NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS } from "../src/plugin-config.ts"

test("registers the built-in requirement orchestration Plugin in the workbench", async () => {
  const registry = createNexumWorkbenchPluginRegistry([])

  await expect(registry.list()).resolves.toMatchObject([
    { id: "requirement-orchestration", status: "registered" },
  ])
  expect(NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS).toEqual(["requirement-orchestration"])
})
