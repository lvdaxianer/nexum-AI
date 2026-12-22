import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumGitWorkspaceProvider } from "../src/workspace-provider.ts"

test("creates a real Git worktree, integrates a branch, and removes it safely", async () => {
  const root = await createRepository("git-provider-success-")
  try {
    const workspaceDirectory = join(root, "workspaces", "workspace-001")
    const provider = createNexumGitWorkspaceProvider()
    const provisioned = await provider.provision({
      workspaceID: "workspace-001",
      sourceDirectory: root,
      workspaceDirectory,
      branch: "nexum/todo-001",
    })
    await Bun.write(join(workspaceDirectory, "README.md"), "from worktree\n")
    await runGit(workspaceDirectory, ["add", "README.md"])
    await runGit(workspaceDirectory, ["commit", "-m", "worktree change"])
    const integrated = await provider.integrate({ workspaceID: "workspace-001", sourceDirectory: root })
    const cleaned = await provider.cleanup({ workspaceID: "workspace-001", workspaceDirectory })
    const worktrees = await runGit(root, ["worktree", "list", "--porcelain"])

    expect(provisioned.branch).toBe("nexum/todo-001")
    expect(integrated.status).toBe("integrated")
    if (integrated.status !== "integrated") throw new Error("expected Git integration to succeed")
    expect(integrated.integrationRevision).toMatch(/^[0-9a-f]{40}$/)
    expect(await readFile(join(root, "README.md"), "utf8")).toBe("from worktree\n")
    expect(cleaned.status).toBe("cleaned")
    expect(worktrees).not.toContain(workspaceDirectory)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("returns a conflict and preserves the worktree when branches conflict", async () => {
  const root = await createRepository("git-provider-conflict-")
  try {
    const workspaceDirectory = join(root, "workspaces", "workspace-002")
    const provider = createNexumGitWorkspaceProvider()
    await provider.provision({
      workspaceID: "workspace-002",
      sourceDirectory: root,
      workspaceDirectory,
      branch: "nexum/todo-002",
    })
    await Bun.write(join(workspaceDirectory, "README.md"), "from worktree\n")
    await runGit(workspaceDirectory, ["add", "README.md"])
    await runGit(workspaceDirectory, ["commit", "-m", "worktree conflict"])
    await Bun.write(join(root, "README.md"), "from source\n")
    await runGit(root, ["add", "README.md"])
    await runGit(root, ["commit", "-m", "source conflict"])

    const result = await provider.integrate({ workspaceID: "workspace-002", sourceDirectory: root })
    const worktrees = await runGit(root, ["worktree", "list", "--porcelain"])

    expect(result).toEqual({ status: "conflicted", failureCode: "git_conflict" })
    expect(worktrees).toContain(workspaceDirectory)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

async function createRepository(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix))
  await mkdir(join(root, "workspaces"), { recursive: true })
  await runGit(root, ["init", "-b", "main"])
  await runGit(root, ["config", "user.email", "nexum@example.test"])
  await runGit(root, ["config", "user.name", "Nexum Test"])
  await Bun.write(join(root, ".gitignore"), "workspaces/\n")
  await Bun.write(join(root, "README.md"), "baseline\n")
  await runGit(root, ["add", "README.md"])
  await runGit(root, ["add", ".gitignore"])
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
