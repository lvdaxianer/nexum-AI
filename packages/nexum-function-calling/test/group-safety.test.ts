import { expect, test } from "bun:test"
import { createBrowserReadonlyTools } from "../src/browser.ts"
import { createGitReadonlyTools, createGitWriteTools } from "../src/git.ts"
import { createOrchestrationTools } from "../src/orchestration.ts"
import { createShellTools } from "../src/shell.ts"
import { createWebReadonlyTools } from "../src/web.ts"
import { createWorkspaceReadonlyTools, createWorkspaceWriteTools } from "../src/workspace.ts"
import { createNexumToolRegistry } from "../src/registry.ts"

test("read-only groups contain only read-only built-in tools", () => {
  const groups = [
    createWorkspaceReadonlyTools(),
    createGitReadonlyTools(),
    createBrowserReadonlyTools(),
    createWebReadonlyTools(),
  ]

  expect(groups.map((group) => group.group.id)).toEqual(["workspace.readonly", "git.readonly", "browser.readonly", "web.readonly"])
  expect(groups.flatMap((group) => group.group.tools).every((tool) => tool.safety === "readonly" && tool.source === "builtin")).toBe(true)
})

test("high-risk groups declare safety and explicit capabilities", () => {
  expect(createWorkspaceWriteTools().group).toMatchObject({ id: "workspace.write", safety: "write", requiredCapabilities: ["workspace.write"] })
  expect(createGitWriteTools().group).toMatchObject({ id: "git.write", safety: "write", requiredCapabilities: ["git.write"] })
  expect(createShellTools().group).toMatchObject({ id: "shell", safety: "execute", requiredCapabilities: ["shell.execute"] })
  expect(createOrchestrationTools().group).toMatchObject({ id: "orchestration", safety: "execute", requiredCapabilities: ["orchestration.execute"] })
  expect(createWorkspaceWriteTools().group.tools.every((tool) => tool.safety === "write")).toBe(true)
  expect(createGitWriteTools().group.tools.every((tool) => tool.safety === "write")).toBe(true)
})

test("unregistered high-risk groups never enter the default catalog", () => {
  const registry = createNexumToolRegistry()
  registry.registerGroup(createWorkspaceReadonlyTools())

  expect(registry.definitions().map((definition) => definition.id)).toEqual(["workspace_list", "workspace_status", "workspace_read", "workspace_search"])
  expect(registry.definitions().some((definition) => definition.safety !== "readonly")).toBe(false)
})

test("missing capability ports return stable configuration failures", async () => {
  const shell = createShellTools().tools[0]!
  const result = await shell.execute({ invocationID: "invoke-1", toolID: "shell_execute", sessionID: "session-a", input: { command: "echo safe" } })

  expect(result).toMatchObject({ status: "failed", error: { code: "tool_configuration" } })
})
