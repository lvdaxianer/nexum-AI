import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumFilesystemWorkspaceProvider } from "../src/workspace-provider.ts"

test("provisions a filesystem workspace, integrates file changes, and cleans idempotently", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-filesystem-provider-"))
  try {
    const sourceDirectory = join(root, "source")
    const workspaceDirectory = join(root, "workspaces", "workspace-001")
    await mkdir(sourceDirectory, { recursive: true })
    await Bun.write(join(sourceDirectory, "README.md"), "before\n")
    const provider = createNexumFilesystemWorkspaceProvider()

    const provisioned = await provider.provision({ workspaceID: "workspace-001", sourceDirectory, workspaceDirectory })
    await writeFile(join(workspaceDirectory, "README.md"), "after\n")
    const integrated = await provider.integrate({ workspaceID: "workspace-001", sourceDirectory })
    const firstCleanup = await provider.cleanup({ workspaceID: "workspace-001", workspaceDirectory })
    const secondCleanup = await provider.cleanup({ workspaceID: "workspace-001", workspaceDirectory })

    expect(provisioned.baselineRevision).toStartWith("manifest:")
    expect(integrated.status).toBe("integrated")
    expect(await readFile(join(sourceDirectory, "README.md"), "utf8")).toBe("after\n")
    expect(firstCleanup.status).toBe("cleaned")
    expect(secondCleanup.status).toBe("cleaned")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("keeps both sides when the source and workspace change the same file", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-filesystem-conflict-"))
  try {
    const sourceDirectory = join(root, "source")
    const workspaceDirectory = join(root, "workspaces", "workspace-002")
    await mkdir(sourceDirectory, { recursive: true })
    await Bun.write(join(sourceDirectory, "config.json"), "baseline\n")
    const provider = createNexumFilesystemWorkspaceProvider()

    await provider.provision({ workspaceID: "workspace-002", sourceDirectory, workspaceDirectory })
    await writeFile(join(workspaceDirectory, "config.json"), "workspace\n")
    await writeFile(join(sourceDirectory, "config.json"), "source\n")
    const result = await provider.integrate({ workspaceID: "workspace-002", sourceDirectory })

    expect(result).toEqual({ status: "conflicted", failureCode: "workspace_conflict" })
    expect(await readFile(join(sourceDirectory, "config.json"), "utf8")).toBe("source\n")
    expect(await readFile(join(workspaceDirectory, "config.json"), "utf8")).toBe("workspace\n")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
