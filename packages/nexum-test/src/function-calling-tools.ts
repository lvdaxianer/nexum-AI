import type { NexumSessionToolRuntime } from "@nexum/application"
import {
  createAttachmentTools,
  createBrowserReadonlyTools,
  createCsvTools,
  createDocumentTools,
  createFilesystemTools,
  createJsonTools,
  createOrchestrationTools,
  createShellTools,
  type NexumToolGroupRegistration,
  type AttachmentDataSourcePort,
  type CsvDataSourcePort,
  type DocumentDataSourcePort,
} from "@nexum/function-calling"
import type { NexumAttachmentResourceRef, NexumJsonObject } from "@nexum/protocol"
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

export const NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS = createNexumTestFunctionCallingToolGroups()

export function installNexumTestFunctionCallingTools(
  runtime: NexumSessionToolRuntime,
  groups: readonly NexumToolGroupRegistration[] = NEXUM_TEST_FUNCTION_CALLING_TOOL_GROUPS,
  options: { readonly dynamicAttachments?: boolean } = {},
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
  runtime.setToolGroupVisibilityResolver(options.dynamicAttachments ? (input) => resolveVisibleAttachmentGroups(groups, input.attachmentResources) : undefined)
}

/**
 * 根据 ready 附件的 MIME 和文件名计算当前 Session 可见的专用 Group。
 *
 * @param groups - 已显式注册的 Tool Group
 * @param resources - 当前 Prompt 携带的附件资源引用
 * @returns 当前 Session 可见的 Group ID
 * @author lvdaxianer@yeah.net
 */
function resolveVisibleAttachmentGroups(
  groups: readonly NexumToolGroupRegistration[],
  resources: readonly NexumAttachmentResourceRef[] | undefined,
): readonly string[] {
  const dynamicGroups = new Set(["attachment.readonly", "dataset.csv", "dataset.json", "document.readonly"])
  const visible = new Set(groups.map((registration) => registration.group.id).filter((id) => !dynamicGroups.has(id)))
  const available = resources?.filter((resource) => resource.status === "ready") ?? []
  if (groups.some((registration) => registration.group.id === "attachment.readonly")) visible.add("attachment.readonly")
  if (available.some(isCsvResource) && groups.some((registration) => registration.group.id === "dataset.csv")) visible.add("dataset.csv")
  if (available.some(isJsonResource) && groups.some((registration) => registration.group.id === "dataset.json")) visible.add("dataset.json")
  if (available.some(isDocumentResource) && groups.some((registration) => registration.group.id === "document.readonly")) visible.add("document.readonly")
  return [...visible]
}

/**
 * 判断附件是否属于 CSV。
 *
 * @param resource - 附件资源引用
 * @returns 是否为 CSV
 * @author lvdaxianer@yeah.net
 */
function isCsvResource(resource: NexumAttachmentResourceRef): boolean {
  return resource.mime === "text/csv" || resource.name.toLowerCase().endsWith(".csv")
}

/**
 * 判断附件是否属于 JSON。
 *
 * @param resource - 附件资源引用
 * @returns 是否为 JSON
 * @author lvdaxianer@yeah.net
 */
function isJsonResource(resource: NexumAttachmentResourceRef): boolean {
  return resource.mime === "application/json" || resource.name.toLowerCase().endsWith(".json")
}

/**
 * 判断附件是否属于文档类解析器支持的格式。
 *
 * @param resource - 附件资源引用
 * @returns 是否为文档格式
 * @author lvdaxianer@yeah.net
 */
function isDocumentResource(resource: NexumAttachmentResourceRef): boolean {
  return [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "text/markdown",
  ].includes(resource.mime) || /\.(pdf|docx|txt|md)$/i.test(resource.name)
}
