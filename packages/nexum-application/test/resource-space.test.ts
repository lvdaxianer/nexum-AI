import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { normalizeNexumToolRequest } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { createNexumResourceSpacePort } from "../src/resource-space.ts"

async function makeSession() {
  const directory = await mkdtemp(join(tmpdir(), "nexum-resource-space-"))
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const session = await sessions.create({ directory })
  return { directory, sessions, session }
}

test("classifies workspace paths and attachment references into separate spaces", async () => {
  const { directory, sessions, session } = await makeSession()
  const space = createNexumResourceSpacePort({ sessions })

  await expect(space.classify(normalizeNexumToolRequest(session.sessionID, "read", { path: "src/index.ts" }))).resolves.toEqual({
    space: "workspace",
    requiresExplicitConsent: false,
  })
  await expect(space.classify(normalizeNexumToolRequest(session.sessionID, "attachment_read", {
    attachmentID: "attachment-1",
    path: "src/index.ts",
  }))).resolves.toEqual({
    space: "file-space",
    requiresExplicitConsent: false,
  })

  await rm(directory, { recursive: true, force: true })
})

test("classifies Shell paths outside the workspace as external", async () => {
  const { directory, sessions, session } = await makeSession()
  const space = createNexumResourceSpacePort({ sessions })

  for (const command of ["cat ~/Downloads/report.xlsx", "echo ok > /tmp/report.txt", "find ../other -type f", "cat \"$OUTSIDE_FILE\""]) {
    await expect(space.classify(normalizeNexumToolRequest(session.sessionID, "shell", { command }))).resolves.toEqual({
      space: "external",
      requiresExplicitConsent: true,
    })
  }

  await rm(directory, { recursive: true, force: true })
})

test("classifies an external Shell cwd before process creation", async () => {
  const { directory, sessions, session } = await makeSession()
  const space = createNexumResourceSpacePort({ sessions })

  await expect(space.classify({
    ...normalizeNexumToolRequest(session.sessionID, "shell_execute", { command: "pwd" }),
    input: { command: "pwd", cwd: "/tmp" },
  })).resolves.toEqual({
    space: "external",
    requiresExplicitConsent: true,
  })

  await rm(directory, { recursive: true, force: true })
})

test("classifies browser access as external before navigation or interaction", async () => {
  const { directory, sessions, session } = await makeSession()
  const space = createNexumResourceSpacePort({ sessions })

  await expect(space.classify({
    ...normalizeNexumToolRequest(session.sessionID, "browser_navigate", { url: "https://example.com" }),
    action: "browser.navigate",
  })).resolves.toEqual({
    space: "external",
    requiresExplicitConsent: true,
  })
  await expect(space.classify({
    ...normalizeNexumToolRequest(session.sessionID, "browser_click", { pageID: "page-1", elementRef: "button-1" }),
    action: "browser.click",
  })).resolves.toEqual({
    space: "external",
    requiresExplicitConsent: true,
  })

  await rm(directory, { recursive: true, force: true })
})
