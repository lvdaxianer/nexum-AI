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
  type AttachmentDataSourcePort,
  type CsvDataSourcePort,
  type DocumentDataSourcePort,
} from "@nexum/function-calling"
import type { NexumJsonObject } from "@nexum/protocol"
import { createCsvDataSource } from "../../nexum-server/src/csv-data-source.ts"
import type { AttachmentResourceStore } from "../../nexum-server/src/attachment-resource.ts"

export type NexumTestFunctionCallingToolSources = {
  readonly attachment?: AttachmentDataSourcePort
  readonly csv?: CsvDataSourcePort
  readonly document?: DocumentDataSourcePort
}

export function createNexumTestAttachmentDataSource(store: AttachmentResourceStore): AttachmentDataSourcePort {
  return {
    list: async ({ sessionID }) => store.list(sessionID),
    status: ({ sessionID, attachmentID }) => store.get(sessionID, attachmentID),
    search: async (input) => {
      const resources = (await store.list(input.sessionID)).filter((resource) => resource.status === "ready")
      const matches = await Promise.all(resources.map((resource) => store.search({ ...input, attachmentID: resource.attachmentID })))
      return matches.flatMap((items) => items).slice(0, input.limit).map((match) => ({
        attachmentID: match.attachmentID,
        locator: match.path,
        snippet: match.content,
      }))
    },
    read: async (input) => {
      const resource = await store.get(input.sessionID, input.attachmentID)
      if (!resource) throw new Error("attachment resource not found")
      const bytes = await store.readChunk(input)
      const nextOffset = input.offset + bytes.byteLength
      return {
        attachmentID: input.attachmentID,
        offset: input.offset,
        content: new TextDecoder().decode(bytes),
        eof: nextOffset >= resource.sizeBytes,
        ...(nextOffset < resource.sizeBytes ? { nextOffset } : {}),
      }
    },
  }
}

export function createNexumTestCsvDataSource(store: AttachmentResourceStore): CsvDataSourcePort {
  const source = createCsvDataSource({
    get: store.get,
    read: store.readChunk,
  })
  return {
    inspect: source.inspect,
    sample: source.sample,
    query: source.query,
    aggregate: source.aggregate,
  }
}

export function createNexumTestDocumentDataSource(store: AttachmentResourceStore): DocumentDataSourcePort {
  return {
    inspect: async ({ sessionID, attachmentID }) => {
      const resource = await store.get(sessionID, attachmentID)
      if (!resource) throw new Error("attachment resource not found")
      return {
        attachmentID: resource.attachmentID,
        name: resource.name,
        mime: resource.mime,
        sizeBytes: resource.sizeBytes,
        status: resource.status,
        ...(resource.summary === undefined ? {} : { summary: resource.summary }),
        ...(resource.entryCount === undefined ? {} : { entryCount: resource.entryCount }),
      } satisfies NexumJsonObject
    },
    search: async (input) => ({
      matches: (await store.search(input)).map((match) => ({
        locator: match.path,
        snippet: match.content,
        ...(match.startLine === undefined ? {} : { startLine: match.startLine }),
        ...(match.endLine === undefined ? {} : { endLine: match.endLine }),
        score: match.score,
      })),
    }),
    read: (input) => store.read({
      sessionID: input.sessionID,
      attachmentID: input.attachmentID,
      path: input.locator,
      maxChars: input.maxBytes,
    }),
  }
}

export function createNexumTestFunctionCallingToolGroups(sources: NexumTestFunctionCallingToolSources = {}): readonly NexumToolGroupRegistration[] {
  return [
    createAttachmentTools(sources.attachment),
    createCsvTools(sources.csv),
    createJsonTools(),
    createDocumentTools(sources.document),
    createWorkspaceReadonlyTools(),
    createWorkspaceWriteTools(),
    createGitReadonlyTools(),
    createGitWriteTools(),
    createBrowserReadonlyTools(),
    createWebReadonlyTools(),
    createShellTools(),
    createOrchestrationTools(),
  ]
}

export const NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS = createNexumTestFunctionCallingToolGroups()

export function installNexumTestFunctionCallingTools(
  runtime: NexumSessionToolRuntime,
  groups: readonly NexumToolGroupRegistration[] = NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS,
): void {
  const initializedSessions = new Set<string>()
  const ensureGroups = (sessionID: string): void => {
    if (initializedSessions.has(sessionID)) return
    groups.forEach((registration) => runtime.registerToolGroup(sessionID, registration))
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
