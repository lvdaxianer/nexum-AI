import type { NexumSessionToolRuntime } from "@nexum/application"
import {
  createAttachmentTools,
  createBrowserReadonlyTools,
  createCsvTools,
  createDocumentTools,
  createGitReadonlyTools,
  createGitWriteTools,
  createJsonTools,
  createOrchestrationTools,
  createShellTools,
  createWebReadonlyTools,
  createWorkspaceReadonlyTools,
  createWorkspaceWriteTools,
  type NexumToolGroupRegistration,
} from "@nexum/function-calling"

export const NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS: readonly NexumToolGroupRegistration[] = [
  createAttachmentTools(),
  createCsvTools(),
  createJsonTools(),
  createDocumentTools(),
  createWorkspaceReadonlyTools(),
  createWorkspaceWriteTools(),
  createGitReadonlyTools(),
  createGitWriteTools(),
  createBrowserReadonlyTools(),
  createWebReadonlyTools(),
  createShellTools(),
  createOrchestrationTools(),
]

export function installNexumTestFunctionCallingTools(runtime: NexumSessionToolRuntime): void {
  const initializedSessions = new Set<string>()
  const ensureGroups = (sessionID: string): void => {
    if (initializedSessions.has(sessionID)) return
    NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS.forEach((registration) => runtime.registerToolGroup(sessionID, registration))
    initializedSessions.add(sessionID)
  }
  const resolveCatalog = runtime.resolveCatalog
  const execute = runtime.port.execute

  Object.assign(runtime, {
    resolveCatalog: async (input: Parameters<typeof resolveCatalog>[0]) => {
      ensureGroups(input.sessionID)
      return resolveCatalog(input)
    },
  })
  Object.assign(runtime.port, {
    execute: async (request: Parameters<typeof execute>[0]) => {
      ensureGroups(request.sessionID)
      return execute(request)
    },
  })
}
