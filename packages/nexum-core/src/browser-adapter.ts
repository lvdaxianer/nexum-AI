import type {
  BrowserAdapterDescriptor,
  BrowserAdapterSelection,
} from "@nexum/protocol"
import { NexumBrowserError, type NexumBrowserBackend } from "./browser-port.js"

/**
 * Core 使用的厂商无关 Browser Adapter 端口。
 *
 * Adapter 只负责把选定 Provider 创建为既有 Browser Backend，不在 Core 暴露供应商凭证或 SDK 类型。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export type NexumBrowserAdapter = {
  readonly descriptor: BrowserAdapterDescriptor
  readonly createBackend: (selection: BrowserAdapterSelection) => Promise<NexumBrowserBackend>
  readonly close?: () => Promise<void>
}

/**
 * Browser Adapter 的注册、查询、选择和资源关闭端口。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export type NexumBrowserAdapterRegistry = {
  readonly register: (adapter: NexumBrowserAdapter) => void
  readonly get: (adapterID: string) => NexumBrowserAdapter | undefined
  readonly list: () => readonly BrowserAdapterDescriptor[]
  readonly select: (selection: BrowserAdapterSelection) => NexumBrowserAdapter
  readonly close: () => Promise<void>
}

/**
 * 创建显式配置的 Browser Adapter Registry。
 *
 * @param options 初始 Browser Adapter 集合
 * @returns 可供 Application 选择和关闭的 Browser Adapter Registry
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function createNexumBrowserAdapterRegistry(options: {
  readonly adapters?: readonly NexumBrowserAdapter[]
} = {}): NexumBrowserAdapterRegistry {
  const adapters = new Map<string, NexumBrowserAdapter>()
  const register = (adapter: NexumBrowserAdapter): void => {
    const adapterID = adapter.descriptor.adapterID
    if (adapters.has(adapterID)) throw new NexumBrowserError("browser_adapter_conflict", `Browser Adapter 已注册：${adapterID}`)
    adapters.set(adapterID, adapter)
  }
  options.adapters?.forEach(register)
  return {
    register,
    get: (adapterID) => adapters.get(adapterID),
    list: () => [...adapters.values()].map((adapter) => adapter.descriptor),
    select: (selection) => selectAdapter(adapters, selection),
    close: async () => {
      await Promise.all([...adapters.values()].map((adapter) => adapter.close?.()))
    },
  }
}

/**
 * 校验用户选择并解析可运行的 Browser Adapter。
 *
 * @param adapters 已注册的 Browser Adapter 映射
 * @param selection 用户选择的 Adapter 和工作模式
 * @returns 可运行的 Browser Adapter
 * @throws {NexumBrowserError} Adapter 不存在、不可用或不支持所选模式时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function selectAdapter(adapters: Map<string, NexumBrowserAdapter>, selection: BrowserAdapterSelection): NexumBrowserAdapter {
  const adapter = adapters.get(selection.adapterID)
  if (!adapter) throw new NexumBrowserError("browser_adapter_not_found", `Browser Adapter 不存在：${selection.adapterID}`)
  if (adapter.descriptor.status !== "available") throw new NexumBrowserError("browser_adapter_unavailable", `Browser Adapter 当前不可用：${selection.adapterID}`)
  if (!adapter.descriptor.modes.includes(selection.mode)) throw new NexumBrowserError("browser_adapter_mode_unsupported", `Browser Adapter 不支持模式：${selection.mode}`, selection.adapterID)
  return adapter
}
