import {
  createLocalPluginSource,
  createNexumPluginRegistry,
} from "@nexum/application"

/**
 * Workbench 默认自动执行的内置 Loop Plugin ID 列表，默认不启用自动编排。
 */
export const NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS = [] as const

/**
 * 创建 Workbench 使用的 Plugin Registry。
 *
 * @param pluginRoots - 用户自定义 Plugin 的扫描根目录
 * @returns 同时包含用户 Plugin 和内置 Plugin 的 Registry
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export function createNexumWorkbenchPluginRegistry(pluginRoots: readonly string[]) {
  return createNexumPluginRegistry({
    sources: [
      createLocalPluginSource(pluginRoots),
    ],
  })
}
