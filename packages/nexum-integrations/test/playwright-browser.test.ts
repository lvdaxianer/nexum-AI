import { expect, test } from "bun:test"
import { createNexumBrowserArtifactStore, createNexumBrowserController } from "@nexum/core"
import { createPlaywrightBrowserBackend } from "../src/playwright-browser.ts"
import type { BrowserAction } from "@nexum/protocol"

test("Playwright Browser 完成 snapshot → action → snapshot，并返回 Artifact 引用", async () => {
  const artifactStore = createNexumBrowserArtifactStore()
  const backend = createPlaywrightBrowserBackend({ artifactStore })
  const controller = createNexumBrowserController({
    backend,
    permission: { authorize: () => true },
  })

  try {
    const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
    const page = await controller.createPage(session.id, { url: "about:blank" })
    await controller.act(page.id, {
      type: "navigate",
      actionID: "navigate_001",
      pageID: page.id,
      url: `data:text/html,${encodeURIComponent("<main><input id='name'><button id='submit' onclick=\"document.querySelector('output').textContent='Clicked'\">Submit</button><output></output><img src='http://127.0.0.1:1/missing.png'><script>console.error('fixture console error')</script></main>")}`,
    })

    let observation = await controller.observe(page.id, { includeDOM: true, includeAccessibility: true })
    expect(observation.elementRefs.map((element) => element.ref)).toEqual(["@e1", "@e2"])
    expect(observation.domRef).toStartWith("browser://")
    expect(observation.accessibilityTree).toContain("Submit")

    await controller.act(page.id, click(page.id, observation, "@e2", "click_001"))
    observation = await controller.observe(page.id, { includeAccessibility: true })
    await controller.act(page.id, fill(page.id, observation, "@e1", "Nexum", "fill_001"))
    observation = await controller.observe(page.id)
    await controller.act(page.id, press(page.id, observation, "@e1", "Enter", "press_001"))
    observation = await controller.observe(page.id)
    await controller.act(page.id, {
      type: "wait",
      actionID: "wait_001",
      pageID: page.id,
      observationID: observation.observationID,
      revision: observation.revision,
      condition: { type: "text", value: "Clicked" },
    })
    const screenshot = await controller.act(page.id, { type: "screenshot", actionID: "screenshot_001", pageID: page.id })
    expect(screenshot.screenshotRef).toStartWith("browser://")
    expect((await artifactStore.list(session.id)).map((artifact) => artifact.kind)).toEqual(["dom", "screenshot"])
    await new Promise((resolve) => setTimeout(resolve, 100))
    const diagnostics = await backend.diagnostics!(session, page, { kinds: ["console", "network"] })
    expect(diagnostics.some((diagnostic) => diagnostic.kind === "console" && diagnostic.level === "error")).toBe(true)
    expect(diagnostics.some((diagnostic) => diagnostic.kind === "network")).toBe(true)
  } finally {
    await backend.close()
  }
})

function click(pageID: string, observation: { readonly observationID: string; readonly revision: number }, elementRef: string, actionID: string): BrowserAction {
  return { type: "click", actionID, pageID, observationID: observation.observationID, revision: observation.revision, elementRef }
}

function fill(pageID: string, observation: { readonly observationID: string; readonly revision: number }, elementRef: string, value: string, actionID: string): BrowserAction {
  return { type: "fill", actionID, pageID, observationID: observation.observationID, revision: observation.revision, elementRef, value }
}

function press(pageID: string, observation: { readonly observationID: string; readonly revision: number }, elementRef: string, key: string, actionID: string): BrowserAction {
  return { type: "press", actionID, pageID, observationID: observation.observationID, revision: observation.revision, elementRef, key }
}
