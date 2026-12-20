import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumFilesystemWorkspaceProvider, createNexumGitWorkspaceProvider } from "../src/workspace-provider.ts"

test("does not claim cleanup for an unknown filesystem workspace", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-provider-safety-"))
  try {
    const workspaceDirectory = join(root, "unknown")
    await mkdir(workspaceDirectory, { recursive: true })
    await Bun.write(join(workspaceDirectory, "keep.txt"), "keep\n")
    const result = await createNexumFilesystemWorkspaceProvider().cleanup({ workspaceID: "unknown", workspaceDirectory })

    expect(result).toEqual({ status: "failed", failureCode: "workspace_not_found" })
    expect(await readFile(join(workspaceDirectory, "keep.txt"), "utf8")).toBe("keep\n")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("keeps a dirty filesystem workspace when cleanup is requested", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-filesystem-dirty-cleanup-"))
  try {
    const sourceDirectory = join(root, "source")
    const workspaceDirectory = join(root, "workspace")
    await mkdir(sourceDirectory, { recursive: true })
    await Bun.write(join(sourceDirectory, "README.md"), "baseline\n")
    const provider = createNexumFilesystemWorkspaceProvider()
    await provider.provision({ workspaceID: "filesystem-dirty", sourceDirectory, workspaceDirectory })
    await Bun.write(join(workspaceDirectory, "README.md"), "unreviewed\n")

    const result = await provider.cleanup({ workspaceID: "filesystem-dirty", workspaceDirectory })

    expect(result).toEqual({ status: "failed", failureCode: "workspace_dirty" })
    expect(await readFile(join(workspaceDirectory, "README.md"), "utf8")).toBe("unreviewed\n")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("classifies dirty Git source and workspace without deleting ownership", async () => {
  const root = await createRepository()
  const workspaceDirectory = join(root, "workspaces", "workspace-001")
  try {
    const provider = createNexumGitWorkspaceProvider()
    await provider.provision({ workspaceID: "workspace-001", sourceDirectory: root, workspaceDirectory, branch: "nexum/safety-001" })
    await Bun.write(join(root, "README.md"), "dirty source\n")
    expect(await provider.integrate({ workspaceID: "workspace-001", sourceDirectory: root })).toEqual({
      status: "conflicted",
      failureCode: "source_dirty",
    })
    await runGit(root, ["checkout", "--", "README.md"])
    await Bun.write(join(workspaceDirectory, "README.md"), "dirty workspace\n")
    expect(await provider.integrate({ workspaceID: "workspace-001", sourceDirectory: root })).toEqual({
      status: "conflicted",
      failureCode: "workspace_dirty",
    })
    expect((await runGit(root, ["worktree", "list", "--porcelain"]))).toContain(workspaceDirectory)
    expect(await provider.cleanup({ workspaceID: "workspace-001", workspaceDirectory })).toEqual({
      status: "failed",
      failureCode: "workspace_dirty",
    })
  } finally {
    await runGit(root, ["worktree", "remove", "--force", workspaceDirectory]).catch(() => undefined)
    await runGit(root, ["branch", "-D", "nexum/safety-001"]).catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  }
})

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "nexum-git-safety-"))
  await mkdir(join(root, "workspaces"), { recursive: true })
  await runGit(root, ["init", "-b", "main"])
  await runGit(root, ["config", "user.email", "nexum@example.test"])
  await runGit(root, ["config", "user.name", "Nexum Test"])
  await Bun.write(join(root, ".gitignore"), "workspaces/\n")
  await Bun.write(join(root, "README.md"), "baseline\n")
  await runGit(root, ["add", ".gitignore", "README.md"])
  await runGit(root, ["commit", "-m", "baseline"])
  return root
}

async function runGit(directory: string, args: readonly string[]): Promise<string> {
  const process = Bun.spawn(["git", "-C", directory, ...args], { stdout: "pipe", stderr: "pipe" })
  const output = await new Response(process.stdout).text()
  const error = await new Response(process.stderr).text()
  if ((await process.exited) !== 0) throw new Error(error.trim() || `git command failed: ${args.join(" ")}`)
  return output
}
