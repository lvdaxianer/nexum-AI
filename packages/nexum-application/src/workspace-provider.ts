import { createHash } from "node:crypto"
import { access, cp, mkdir, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, relative } from "node:path"
import { NexumWorkspaceProviderError, type NexumWorkspaceProvider } from "@nexum/core"

type FileManifest = ReadonlyMap<string, string>
type FilesystemWorkspaceRecord = {
  readonly sourceDirectory: string
  readonly workspaceDirectory: string
  readonly baseline: FileManifest
}

export function createNexumFilesystemWorkspaceProvider(): NexumWorkspaceProvider {
  const records = new Map<string, FilesystemWorkspaceRecord>()
  const cleaned = new Set<string>()
  return {
    backend: "filesystem",
    async provision(input) {
      try {
        const baseline = await createManifest(input.sourceDirectory)
        await mkdir(input.workspaceDirectory, { recursive: true })
        if (!isScratchRoot(input.sourceDirectory)) await copyTree(input.sourceDirectory, input.workspaceDirectory)
        records.set(input.workspaceID, {
          sourceDirectory: input.sourceDirectory,
          workspaceDirectory: input.workspaceDirectory,
          baseline,
        })
        cleaned.delete(input.workspaceID)
        return {
          path: input.workspaceDirectory,
          baselineRevision: `manifest:${manifestDigest(baseline)}`,
          ...(input.branch ? { branch: input.branch } : {}),
        }
      } catch (error) {
        if (error instanceof NexumWorkspaceProviderError) throw error
        throw new NexumWorkspaceProviderError("provision_failed", error instanceof Error ? error.message : "filesystem provision failed")
      }
    },
    async integrate(input) {
      const record = records.get(input.workspaceID)
      if (!record) throw new NexumWorkspaceProviderError("not_found", `workspace ${input.workspaceID}`)
      const source = await createManifest(input.sourceDirectory)
      const workspace = await createManifest(record.workspaceDirectory)
      const conflicts = changedPaths(record.baseline, source, workspace).filter(
        (path) => record.baseline.get(path) !== source.get(path) && record.baseline.get(path) !== workspace.get(path) && source.get(path) !== workspace.get(path),
      )
      if (conflicts.length > 0) return { status: "conflicted", failureCode: "workspace_conflict" }
      await applyWorkspaceChanges(record.baseline, source, workspace, record.workspaceDirectory, input.sourceDirectory)
      const baseline = await createManifest(input.sourceDirectory)
      records.set(input.workspaceID, { ...record, baseline })
      return { status: "integrated", integrationRevision: `manifest:${manifestDigest(baseline)}` }
    },
    async cleanup(input) {
      const record = records.get(input.workspaceID)
      if (!record) return cleaned.has(input.workspaceID) ? { status: "cleaned" } : { status: "failed", failureCode: "workspace_not_found" }
      if (manifestDigest(await createManifest(record.workspaceDirectory)) !== manifestDigest(record.baseline)) return { status: "failed", failureCode: "workspace_dirty" }
      try {
        await rm(input.workspaceDirectory, { recursive: true, force: true })
        records.delete(input.workspaceID)
        cleaned.add(input.workspaceID)
        return { status: "cleaned" }
      } catch (error) {
        return { status: "failed", failureCode: error instanceof Error ? error.name : "cleanup_failed" }
      }
    },
  }
}

export function createNexumGitWorkspaceProvider(): NexumWorkspaceProvider {
  const records = new Map<string, { readonly sourceDirectory: string; readonly workspaceDirectory: string; readonly branch: string }>()
  const cleaned = new Set<string>()
  return {
    backend: "git",
    async provision(input) {
      const branch = input.branch ?? `nexum/${input.workspaceID}`
      const repository = await tryGit(input.sourceDirectory, ["rev-parse", "--show-toplevel"])
      if (!repository.ok) throw new NexumWorkspaceProviderError("provision_failed", "source directory is not a Git repository")
      await mkdir(dirname(input.workspaceDirectory), { recursive: true })
      const result = await tryGit(input.sourceDirectory, ["worktree", "add", "-b", branch, input.workspaceDirectory, "HEAD"])
      if (!result.ok) throw new NexumWorkspaceProviderError("provision_failed", result.error)
      records.set(input.workspaceID, {
        sourceDirectory: input.sourceDirectory,
        workspaceDirectory: input.workspaceDirectory,
        branch,
      })
      cleaned.delete(input.workspaceID)
      const baselineRevision = await runGit(input.sourceDirectory, ["rev-parse", "HEAD"])
      return { path: input.workspaceDirectory, baselineRevision, branch }
    },
    async integrate(input) {
      const record = records.get(input.workspaceID)
      if (!record) throw new NexumWorkspaceProviderError("not_found", `workspace ${input.workspaceID}`)
      const workspaceStatus = await runGit(record.workspaceDirectory, ["status", "--porcelain"])
      if (workspaceStatus.trim()) return { status: "conflicted", failureCode: "workspace_dirty" }
      const sourceStatus = await runGit(record.sourceDirectory, ["status", "--porcelain"])
      if (sourceStatus.trim()) return { status: "conflicted", failureCode: "source_dirty" }
      const merge = await tryGit(record.sourceDirectory, ["merge", "--no-ff", "--no-edit", record.branch])
      if (!merge.ok) {
        await tryGit(record.sourceDirectory, ["merge", "--abort"])
        return { status: "conflicted", failureCode: "git_conflict" }
      }
      return { status: "integrated", integrationRevision: await runGit(record.sourceDirectory, ["rev-parse", "HEAD"]) }
    },
    async cleanup(input) {
      const record = records.get(input.workspaceID)
      if (!record) return cleaned.has(input.workspaceID) ? { status: "cleaned" } : { status: "failed", failureCode: "workspace_not_found" }
      if ((await runGit(record.workspaceDirectory, ["status", "--porcelain"])).trim()) return { status: "failed", failureCode: "workspace_dirty" }
      const mergedBranches = await runGit(record.sourceDirectory, ["branch", "--merged", "HEAD"])
      if (!mergedBranches.split("\n").some((line) => line.replace(/^[*+ ]+/, "").trim() === record.branch)) {
        return { status: "failed", failureCode: "branch_not_merged" }
      }
      const removed = await tryGit(record.sourceDirectory, ["worktree", "remove", record.workspaceDirectory])
      if (!removed.ok) return { status: "failed", failureCode: "worktree_remove_failed" }
      const deleted = await tryGit(record.sourceDirectory, ["branch", "-d", record.branch])
      if (!deleted.ok) return { status: "failed", failureCode: "branch_delete_failed" }
      records.delete(input.workspaceID)
      cleaned.add(input.workspaceID)
      return { status: "cleaned" }
    },
  }
}

async function createManifest(rootDirectory: string): Promise<FileManifest> {
  const entries = new Map<string, string>()
  if (isScratchRoot(rootDirectory)) return entries
  await visit(rootDirectory, rootDirectory, entries)
  return entries
}

async function visit(rootDirectory: string, directory: string, entries: Map<string, string>): Promise<void> {
  if (!(await isReadable(directory))) return
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === ".nexum") continue
    const absolutePath = join(directory, entry.name)
    if (entry.isDirectory()) {
      await visit(rootDirectory, absolutePath, entries)
      continue
    }
    if (!entry.isFile() || !(await isReadable(absolutePath))) continue
    const content = await readFile(absolutePath).catch(() => undefined)
    if (!content) continue
    entries.set(relative(rootDirectory, absolutePath), createHash("sha256").update(content).digest("hex"))
  }
}

async function copyTree(sourceDirectory: string, targetDirectory: string): Promise<void> {
  if (!(await isReadable(sourceDirectory))) return
  for (const entry of await readdir(sourceDirectory, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === ".nexum") continue
    const sourcePath = join(sourceDirectory, entry.name)
    const targetPath = join(targetDirectory, entry.name)
    if (entry.isDirectory()) {
      await mkdir(targetPath, { recursive: true })
      await copyTree(sourcePath, targetPath)
      continue
    }
    if (entry.isFile() && (await isReadable(sourcePath))) await cp(sourcePath, targetPath, { force: true }).catch(() => undefined)
  }
}

async function isReadable(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false)
}

function isScratchRoot(directory: string): boolean {
  return directory === "/tmp" || directory === tmpdir()
}

function changedPaths(baseline: FileManifest, source: FileManifest, workspace: FileManifest): readonly string[] {
  return Array.from(new Set([...baseline.keys(), ...source.keys(), ...workspace.keys()]))
}

async function applyWorkspaceChanges(
  baseline: FileManifest,
  source: FileManifest,
  workspace: FileManifest,
  workspaceDirectory: string,
  sourceDirectory: string,
): Promise<void> {
  for (const path of changedPaths(baseline, source, workspace)) {
    const baselineHash = baseline.get(path)
    const sourceHash = source.get(path)
    const workspaceHash = workspace.get(path)
    if (baselineHash === workspaceHash) continue
    if (workspaceHash) {
      await mkdir(dirname(join(sourceDirectory, path)), { recursive: true })
      await cp(join(workspaceDirectory, path), join(sourceDirectory, path), { force: true })
      continue
    }
    if (baselineHash === sourceHash && sourceHash) await rm(join(sourceDirectory, path), { force: true })
  }
}

function manifestDigest(manifest: FileManifest): string {
  return createHash("sha256").update(JSON.stringify(Array.from(manifest.entries()).sort(([left], [right]) => left.localeCompare(right)))).digest("hex")
}

async function runGit(directory: string, args: readonly string[]): Promise<string> {
  const result = await tryGit(directory, args)
  if (result.ok) return result.output.trim()
  throw new NexumWorkspaceProviderError("provision_failed", result.error)
}

async function tryGit(directory: string, args: readonly string[]): Promise<{ readonly ok: true; readonly output: string } | { readonly ok: false; readonly error: string }> {
  const process = Bun.spawn(["git", "-C", directory, ...args], { stdout: "pipe", stderr: "pipe" })
  const output = await new Response(process.stdout).text()
  const error = await new Response(process.stderr).text()
  if ((await process.exited) === 0) return { ok: true, output }
  return { ok: false, error: error.trim() || `git command failed: ${args.join(" ")}` }
}
