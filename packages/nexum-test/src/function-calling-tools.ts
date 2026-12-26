import type { NexumSessionToolRuntime } from "@nexum/application"
import {
  createAttachmentTools,
  createAttachmentToolResolver,
  createBrowserReadonlyTools,
  createCsvTools,
  createCsvToolResolver,
  createDocumentTools,
  createDocumentToolResolver,
  createFilesystemTools,
  createJsonTools,
  createJsonToolResolver,
  createOrchestrationTools,
  createShellTools,
  createNexumFunctionCallingToolResolver,
  type NexumToolGroupRegistration,
  type AttachmentDataSourcePort,
  type CsvDataSourcePort,
  type DocumentDataSourcePort,
} from "@nexum/function-calling"
import type { NexumToolResolveContext, NexumToolResolver } from "@nexum/core"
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
    createFilesystemTools(),
    createBrowserReadonlyTools(),
    createShellTools(),
    createOrchestrationTools(),
  ]
}

export function createNexumTestFunctionCallingToolResolvers(sources: NexumTestFunctionCallingToolSources = {}): readonly NexumToolResolver[] {
  return [
    createAttachmentToolResolver({ dataSource: sources.attachment }),
    createCsvToolResolver({ dataSource: sources.csv }),
    createJsonToolResolver(),
    createDocumentToolResolver({ dataSource: sources.document }),
  ]
}

export const NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS = createNexumTestFunctionCallingToolGroups()

export function installNexumTestFunctionCallingTools(
  runtime: NexumSessionToolRuntime,
  groups: readonly NexumToolGroupRegistration[] = NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS,
  options: { readonly dynamicAttachments?: boolean; readonly resolvers?: readonly NexumToolResolver[] } = {},
): void {
  const initializedSessions = new Set<string>()
  const dynamicGroupIDs = new Set(["attachment.readonly", "dataset.csv", "dataset.json", "document.readonly"])
  const ensureGroups = (sessionID: string): void => {
    if (initializedSessions.has(sessionID)) return
    groups
      .filter((registration) => !options.dynamicAttachments || !dynamicGroupIDs.has(registration.group.id))
      .forEach((registration) => runtime.registerToolGroup(sessionID, registration))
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
  if (options.dynamicAttachments) {
    const resolvers = options.resolvers ?? createResolversFromGroups(groups)
    resolvers.forEach(runtime.registerToolResolver)
  }
}

function createResolversFromGroups(groups: readonly NexumToolGroupRegistration[]): readonly NexumToolResolver[] {
  return [
    resolverForGroup(groups, "attachment.readonly", "attachment", (context) => context.attachments.some((attachment) => attachment.status === "ready")),
    resolverForGroup(groups, "dataset.csv", "csv", (context) => matches(context, [".csv"], ["text/csv", "application/csv"])),
    resolverForGroup(groups, "dataset.json", "json", (context) => matches(context, [".json"], ["application/json"])),
    resolverForGroup(groups, "document.readonly", "document", (context) => matches(context, [".pdf", ".docx", ".txt", ".md"], ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "text/markdown"])),
  ].filter((resolver): resolver is NexumToolResolver => resolver !== undefined)
}

function resolverForGroup(
  groups: readonly NexumToolGroupRegistration[],
  groupID: string,
  resolverID: string,
  matchesContext: (context: NexumToolResolveContext) => boolean,
): NexumToolResolver | undefined {
  const registration = groups.find((item) => item.group.id === groupID)
  return registration === undefined ? undefined : createNexumFunctionCallingToolResolver({ resolverID: `test.${resolverID}`, registration, matches: matchesContext })
}

function matches(context: NexumToolResolveContext, extensions: readonly string[], mimes: readonly string[]): boolean {
  return context.attachments.some((attachment) => attachment.status === "ready" && (
    extensions.includes(attachment.extension?.toLowerCase() ?? "") || mimes.includes(attachment.mime?.toLowerCase() ?? "")
  ))
}
