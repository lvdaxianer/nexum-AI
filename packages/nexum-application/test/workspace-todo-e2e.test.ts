import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { NexumWorkspaceProvider } from "@nexum/core"
import { createInMemoryWorkspaceLifecycleStores } from "@nexum/persistence-memory"
import { createNexumWorkspaceLifecycleService } from "../src/workspace-lifecycle.ts"
import { createNexumFilesystemWorkspaceProvider, createNexumGitWorkspaceProvider } from "../src/workspace-provider.ts"

test("runs a Git Todo through review, integration, cleanup, and real worktree removal", async () => {
  const result = await runTodoScenario("git")

  expect(result.sourceText).toBe("implemented by agent\n")
  expect(result.workspaceList).not.toContain(result.workspaceDirectory)
  expect(result.workspaceExists).toBe(false)
  expect(result.events).toEqual(expectedLifecycleEvents())
})

test("runs a filesystem Todo through review, file integration, and cleanup", async () => {
  const result = await runTodoScenario("filesystem")

  expect(result.sourceText).toBe("implemented by agent\n")
  expect(result.workspaceExists).toBe(false)
  expect(result.events).toEqual(expectedLifecycleEvents())
})

async function runTodoScenario(backend: "git" | "filesystem") {
  const root = await mkdtemp(join(tmpdir(), `nexum-todo-${backend}-`))
  try {
    const sourceDirectory = join(root, "source")
    const workspaceDirectory = join(root, "workspaces", "workspace-001")
    await mkdir(sourceDirectory, { recursive: true })
    await Bun.write(join(sourceDirectory, "README.md"), "baseline\n")
    if (backend === "git") await initializeGitRepository(sourceDirectory)

    const events: string[] = []
    const service = createNexumWorkspaceLifecycleService({
      stores: createInMemoryWorkspaceLifecycleStores(),
      publish: async (event) => {
        events.push(event.type)
      },
    })
    const provider: NexumWorkspaceProvider = backend === "git"
      ? createNexumGitWorkspaceProvider()
      : createNexumFilesystemWorkspaceProvider()
    const todo = await service.createTodo({ title: `${backend} Todo`, sessionID: "agent_001", requestID: `${backend}:todo` })
    const requested = await service.requestWorkspace({
      attemptID: todo.attempt.attemptID,
      backend,
      path: workspaceDirectory,
      branch: backend === "git" ? `nexum/${backend}-todo` : undefined,
      sessionID: "agent_001",
      requestID: `${backend}:workspace`,
    })
    const provisioned = await provider.provision({
      workspaceID: requested.workspaceID,
      sourceDirectory,
      workspaceDirectory,
      ...(requested.branch ? { branch: requested.branch } : {}),
    })
    await service.provisionWorkspace(requested.workspaceID, provisioned)
    await service.startWorkspace(requested.workspaceID)

    await Bun.write(join(workspaceDirectory, "result.txt"), "implemented by agent\n")
    if (backend === "git") {
      await runGit(workspaceDirectory, ["add", "result.txt"])
      await runGit(workspaceDirectory, ["commit", "-m", "implement Todo"])
    }
    const review = await service.completeTask(requested.workspaceID)
    expect(review.status).toBe("awaiting_review")

    await service.requestIntegration(requested.workspaceID)
    const integrated = await provider.integrate({ workspaceID: requested.workspaceID, sourceDirectory })
    expect(integrated.status).toBe("integrated")
    if (integrated.status !== "integrated") throw new Error(`expected integration to succeed: ${integrated.failureCode}`)
    const integratedWorkspace = await service.completeIntegration(requested.workspaceID, integrated.integrationRevision)
    expect(integratedWorkspace.status).toBe("integrated")

    await service.requestCleanup(requested.workspaceID)
    const cleanup = await provider.cleanup({ workspaceID: requested.workspaceID, workspaceDirectory })
    expect(cleanup.status).toBe("cleaned")
    const cleaned = await service.completeCleanup(requested.workspaceID)
    expect(cleaned.status).toBe("cleaned")

    return {
      sourceText: await readFile(join(sourceDirectory, "result.txt"), "utf8"),
      workspaceDirectory,
      workspaceList: backend === "git" ? await runGit(sourceDirectory, ["worktree", "list", "--porcelain"]) : "",
      workspaceExists: await pathExists(workspaceDirectory),
      events,
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

function expectedLifecycleEvents() {
  return [
    "work-item.created",
    "mission.created",
    "workspace.requested",
    "workspace.provisioning",
    "workspace.ready",
    "workspace.started",
    "work-item.status.changed",
    "mission.started",
    "workspace.task.completed",
    "workspace.review.requested",
    "work-item.status.changed",
    "workspace.integration.requested",
    "workspace.integration.completed",
    "work-item.status.changed",
    "mission.completed",
    "workspace.cleanup.requested",
    "workspace.cleaned",
  ]
}

async function initializeGitRepository(directory: string): Promise<void> {
  await runGit(directory, ["init", "-b", "main"])
  await runGit(directory, ["config", "user.email", "nexum@example.test"])
  await runGit(directory, ["config", "user.name", "Nexum Test"])
  await runGit(directory, ["add", "README.md"])
  await runGit(directory, ["commit", "-m", "baseline"])
}

async function runGit(directory: string, args: readonly string[]): Promise<string> {
  const process = Bun.spawn(["git", "-C", directory, ...args], { stdout: "pipe", stderr: "pipe" })
  const output = await new Response(process.stdout).text()
  const error = await new Response(process.stderr).text()
  if ((await process.exited) !== 0) throw new Error(error.trim() || `git command failed: ${args.join(" ")}`)
  return output
}

async function pathExists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false)
}
