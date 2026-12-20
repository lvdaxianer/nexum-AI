import { randomUUID } from "node:crypto"
import { mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import type { NexumSubagentWorkspace, NexumSubagentWorkspaceManager } from "@nexum/core"

export function createNexumLocalSubagentWorkspaceManager(): NexumSubagentWorkspaceManager {
  return {
    async create(input) {
      const workspaceID = randomUUID()
      const path = join(input.parentDirectory, ".nexum", "workspaces", workspaceID)
      await mkdir(path, { recursive: true })
      return {
        workspaceID,
        path,
        reference: "directory",
        baselineRevision: await baselineRevision(input.parentDirectory),
        cleanupStatus: "active",
      }
    },
    async cleanup(workspace) {
      if (workspace.cleanupStatus === "cleaned") return workspace
      try {
        await rm(workspace.path, { recursive: true, force: true })
        return {
          ...workspace,
          cleanupStatus: "cleaned",
          cleanedAt: new Date().toISOString(),
          cleanupFailureCode: undefined,
        }
      } catch (error) {
        return {
          ...workspace,
          cleanupStatus: "failed",
          cleanupFailureCode: error instanceof Error ? error.name : "cleanup_failed",
        }
      }
    },
  }
}

async function baselineRevision(directory: string): Promise<string> {
  const process = Bun.spawn(["git", "-C", directory, "rev-parse", "HEAD"], { stdout: "pipe", stderr: "ignore" })
  const output = await new Response(process.stdout).text()
  if ((await process.exited) !== 0) return "filesystem"
  return output.trim() || "filesystem"
}

export type { NexumSubagentWorkspace }
