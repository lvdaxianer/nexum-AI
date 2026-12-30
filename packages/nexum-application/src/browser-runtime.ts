import type {
  NexumBrowserAdapterRegistry,
  NexumBrowserArtifactStore,
  NexumBrowserBackend,
  NexumBrowserController,
  NexumBrowserEventSink,
  NexumBrowserPermissionPolicy,
  McpServerScope,
  McpPort,
} from "@nexum/core"
import { createNexumBrowserArtifactStore, createNexumBrowserController, NexumBrowserError, projectNexumBrowserEvent } from "@nexum/core"
import type { BrowserAdapterDescriptor, BrowserAdapterSelection, BrowserCapability, BrowserEvent, BrowserSelection } from "@nexum/protocol"

/**
 * Browser Passthrough 允许暴露的 MCP Server 与作用域。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export interface NexumBrowserPassthroughOptions {
  readonly serverID: string
  readonly scope?: McpServerScope
}

export interface NexumApplicationBrowserRuntimeOptions {
  readonly backend?: NexumBrowserBackend
  readonly adapterRegistry?: NexumBrowserAdapterRegistry
  /** 仅在 Registry 由当前 Browser Runtime 创建或专属拥有时设为 owned。 */
  readonly adapterRegistryOwnership?: "borrowed" | "owned"
  readonly selection?: BrowserSelection
  readonly adapterSelection?: BrowserAdapterSelection
  readonly mcp?: McpPort
  readonly passthrough?: NexumBrowserPassthroughOptions
  readonly artifactStore?: NexumBrowserArtifactStore
  readonly permission?: NexumBrowserPermissionPolicy
  readonly events?: NexumBrowserEventSink
  readonly now?: () => string
}

export interface NexumApplicationBrowserRuntime {
  readonly backend: NexumBrowserBackend
  readonly adapter?: BrowserAdapterDescriptor
  readonly capabilities: readonly BrowserCapability[]
  readonly artifactStore: NexumBrowserArtifactStore
  readonly controller: NexumBrowserController
  readonly closeOwnerSession: (ownerSessionID: string) => Promise<void>
  readonly close: () => Promise<void>
}

export function createNexumApplicationBrowserRuntime(options: NexumApplicationBrowserRuntimeOptions): NexumApplicationBrowserRuntime {
  const provider = resolveProvider(options)
  const artifactStore = options.artifactStore ?? createNexumBrowserArtifactStore()
  const controller = createController(options, provider.backend)
  return {
    backend: provider.backend,
    ...(provider.adapter ? { adapter: provider.adapter } : {}),
    capabilities: provider.adapter?.capabilities ?? provider.backend.descriptor.capabilities,
    artifactStore,
    controller,
    closeOwnerSession: (ownerSessionID) => closeOwnerSession(controller, ownerSessionID),
    close: () => closeRuntime(controller, provider.backend, provider.registry, options.adapterRegistryOwnership === "owned"),
  }
}

/**
 * 创建绑定已解析 Backend 的 Browser Controller。
 *
 * @param options Browser Runtime 配置
 * @param backend 已解析的 Browser Backend
 * @returns Browser Controller
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createController(options: NexumApplicationBrowserRuntimeOptions, backend: NexumBrowserBackend): NexumBrowserController {
  return createNexumBrowserController({
    backend,
    ...(options.permission ? { permission: options.permission } : {}),
    ...(options.events ? { events: options.events } : {}),
    ...(options.now ? { now: options.now } : {}),
  })
}

/**
 * 关闭指定 owner Session 创建的 Browser Session。
 *
 * @param controller Browser Controller
 * @param ownerSessionID owner Session 标识
 * @returns 关闭操作 Promise
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
async function closeOwnerSession(controller: NexumBrowserController, ownerSessionID: string): Promise<void> {
  const owned = controller.listSessions().filter((session) => session.ownerSessionID === ownerSessionID && session.status !== "closed")
  await Promise.all(owned.map((session) => controller.closeSession(session.id, { callerSessionID: ownerSessionID })))
}

/**
 * 关闭 Browser Session 并释放 Backend 资源。
 *
 * @param controller Browser Controller
 * @param backend Browser Backend
 * @returns 关闭操作 Promise
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
async function closeRuntime(controller: NexumBrowserController, backend: NexumBrowserBackend, registry: NexumBrowserAdapterRegistry | undefined, closeRegistry: boolean): Promise<void> {
  await Promise.all(controller.listSessions().filter((session) => session.status !== "closed").map((session) => controller.closeSession(session.id, { callerSessionID: session.ownerSessionID })))
  await backend.close?.()
  if (closeRegistry) await registry?.close()
}

/**
 * 解析直接 Backend 或用户明确选择的 Adapter，禁止隐式切换 Provider。
 *
 * @param options Browser Runtime 配置
 * @returns 运行时使用的 Backend 和可选 Adapter 描述
 * @throws {NexumBrowserError} 配置不完整或同时提供两种 Provider 时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function resolveProvider(options: NexumApplicationBrowserRuntimeOptions): {
  readonly backend: NexumBrowserBackend
  readonly adapter?: BrowserAdapterDescriptor
  readonly registry?: NexumBrowserAdapterRegistry
} {
  const selection = resolveAdapterSelection(options)
  if (options.backend && (options.adapterRegistry || selection)) {
    throw new NexumBrowserError("browser_invalid_request", "Browser Backend 与 Adapter 选择不能同时配置")
  }
  if (options.backend) return { backend: options.backend }
  if (!options.adapterRegistry || !selection) {
    throw new NexumBrowserError("browser_invalid_request", "Browser Runtime 需要 Backend 或完整 Adapter 选择")
  }
  const adapter = options.adapterRegistry.select(selection)
  return { backend: adapter.createBackend(selection), adapter: adapter.descriptor, registry: options.adapterRegistry }
}

/**
 * 将统一 Browser Selection 解析为 Normalized Adapter 选择。
 *
 * @param options Browser Runtime 配置
 * @returns Normalized Adapter 选择；Passthrough 不创建 Browser Backend
 * @throws {NexumBrowserError} 同时配置旧新选择或直接请求 Passthrough Backend 时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function resolveAdapterSelection(options: NexumApplicationBrowserRuntimeOptions): BrowserAdapterSelection | undefined {
  if (options.selection && options.adapterSelection) throw new NexumBrowserError("browser_invalid_request", "Browser Runtime 不能同时配置 selection 和 adapterSelection")
  if (!options.selection) return options.adapterSelection
  if (options.selection.mode === "passthrough") throw new NexumBrowserError("browser_adapter_mode_unsupported", "Passthrough 不创建 Browser Backend")
  return options.selection
}

export function createNexumBrowserRuntimeEventSink(events: { readonly publish: (event: {
  readonly eventID?: string
  readonly type: string
  readonly sessionID: string
  readonly sequence: number
  readonly occurredAt?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly data?: Record<string, unknown>
}) => Promise<void> }): NexumBrowserEventSink {
  return {
    publish: async (event: BrowserEvent) => events.publish(projectNexumBrowserEvent(event)),
  }
}
