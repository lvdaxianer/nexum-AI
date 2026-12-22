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

test("uses a real Git worktree and persists the provider-backed workspace snapshot", async () => {
  const parentDirectory = await mkdtemp(join(tmpdir(), "nexum-subagent-git-workspace-"))
  try {
    await runGit(parentDirectory, ["init", "-b", "main"])
    await runGit(parentDirectory, ["config", "user.email", "nexum@example.test"])
    await runGit(parentDirectory, ["config", "user.name", "Nexum Test"])
    await Bun.write(join(parentDirectory, ".gitignore"), ".nexum/\n")
    await Bun.write(join(parentDirectory, "README.md"), "baseline\n")
    await runGit(parentDirectory, ["add", ".gitignore", "README.md"])
    await runGit(parentDirectory, ["commit", "-m", "baseline"])
    const manager = createNexumLocalSubagentWorkspaceManager()
    const workspace = await manager.create({ parentSessionID: "parent", childSessionID: "child", parentDirectory })
    const worktrees = await runGit(parentDirectory, ["worktree", "list", "--porcelain"])

    expect(workspace).toMatchObject({ backend: "git", sourceDirectory: parentDirectory, cleanupStatus: "active" })
    expect(worktrees).toContain(workspace.path)
    await manager.cleanup(workspace)
  } finally {
    await rm(parentDirectory, { recursive: true, force: true })
  }
})

async function runGit(directory: string, args: readonly string[]): Promise<string> {
  const process = Bun.spawn(["git", "-C", directory, ...args], { stdout: "pipe", stderr: "pipe" })
  const output = await new Response(process.stdout).text()
  const error = await new Response(process.stderr).text()
  if ((await process.exited) !== 0) throw new Error(error.trim() || `git command failed: ${args.join(" ")}`)
  return output
}
