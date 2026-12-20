import { afterEach, expect, test } from "bun:test"
import { access, constants, mkdtemp, stat, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumLocalSubagentWorkspaceManager } from "../src/subagent-workspace.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("creates and idempotently cleans a real child workspace directory", async () => {
  const parentDirectory = await mkdtemp(join(tmpdir(), "nexum-subagent-workspace-"))
  directories.push(parentDirectory)
  const manager = createNexumLocalSubagentWorkspaceManager()
  const workspace = await manager.create({ parentSessionID: "parent", childSessionID: "child", parentDirectory })

  expect(workspace).toMatchObject({ reference: "directory", cleanupStatus: "active", baselineRevision: expect.any(String) })
  expect((await stat(workspace.path)).isDirectory()).toBe(true)
  await access(workspace.path, constants.R_OK | constants.W_OK)

  const cleaned = await manager.cleanup(workspace)
  const repeated = await manager.cleanup(cleaned)
  expect(cleaned.cleanupStatus).toBe("cleaned")
  expect(repeated).toEqual(cleaned)
  await expect(stat(workspace.path)).rejects.toThrow()
})
