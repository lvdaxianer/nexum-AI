import { randomUUID } from "node:crypto"
import { join } from "node:path"
import type { NexumSubagentWorkspace, NexumSubagentWorkspaceManager } from "@nexum/core"
import { createNexumFilesystemWorkspaceProvider, createNexumGitWorkspaceProvider } from "./workspace-provider.ts"

export function createNexumLocalSubagentWorkspaceManager(): NexumSubagentWorkspaceManager {
  const filesystem = createNexumFilesystemWorkspaceProvider()
  const git = createNexumGitWorkspaceProvider()
  return {
    async create(input) {
      const workspaceID = randomUUID()
      const path = join(input.parentDirectory, ".nexum", "workspaces", workspaceID)
      const isGit = await isGitDirectory(input.parentDirectory)
      if (isGit) {
        const provisioned = await git.provision({
          workspaceID,
          sourceDirectory: input.parentDirectory,
          workspaceDirectory: path,
          branch: `nexum/subagent/${input.childSessionID}`,
        })
        return {
          workspaceID,
          path: provisioned.path,
          reference: "git",
          backend: "git",
          sourceDirectory: input.parentDirectory,
          branch: provisioned.branch,
          baselineRevision: provisioned.baselineRevision,
          cleanupStatus: "active",
        }
      }
      const provisioned = await filesystem.provision({
        workspaceID,
        sourceDirectory: input.parentDirectory,
        workspaceDirectory: path,
      })
      return {
        workspaceID,
        path: provisioned.path,
        reference: "directory",
        backend: "filesystem",
        sourceDirectory: input.parentDirectory,
        baselineRevision: provisioned.baselineRevision,
        cleanupStatus: "active",
      }
    },
    async integrate(workspace) {
      if (!workspace.sourceDirectory || !workspace.backend) return workspace
      const provider = workspace.backend === "git" ? git : filesystem
      const result = await provider.integrate({ workspaceID: workspace.workspaceID, sourceDirectory: workspace.sourceDirectory })
      if (result.status === "integrated") {
        return {
          ...workspace,
          ...(result.integrationRevision ? { baselineRevision: result.integrationRevision } : {}),
        }
      }
      return { ...workspace, cleanupStatus: "failed", cleanupFailureCode: result.failureCode }
    },
    async cleanup(workspace) {
      if (workspace.cleanupStatus === "cleaned") return workspace
      if (!workspace.sourceDirectory || !workspace.backend) {
        return {
          ...workspace,
          cleanupStatus: "cleaned",
          cleanedAt: new Date().toISOString(),
          cleanupFailureCode: undefined,
        }
      }
      const provider = workspace.backend === "git" ? git : filesystem
      const result = await provider.cleanup({ workspaceID: workspace.workspaceID, workspaceDirectory: workspace.path })
      if (result.status === "failed") return { ...workspace, cleanupStatus: "failed", cleanupFailureCode: result.failureCode }
      return {
        ...workspace,
        cleanupStatus: "cleaned",
        cleanedAt: new Date().toISOString(),
        cleanupFailureCode: undefined,
      }
    },
  }
}

async function isGitDirectory(directory: string): Promise<boolean> {
  const process = Bun.spawn(["git", "-C", directory, "rev-parse", "--show-toplevel"], { stdout: "ignore", stderr: "ignore" })
  return (await process.exited) === 0
}

export type { NexumSubagentWorkspace }
