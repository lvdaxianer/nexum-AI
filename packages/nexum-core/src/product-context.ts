// Nexum 的通用产品上下文。
import { loadNexumPromptResource } from "./prompt-resources.js"

export const NEXUM_PRODUCT_CONTEXT_SOURCE_ID = "runtime:product-context"
const productContextResource = new URL("./prompts/product-context.txt", import.meta.url)
const PRODUCT_CONTEXT_FALLBACK = "Nexum product context unavailable."

const loadedProductContext = await loadNexumPromptResource(productContextResource, PRODUCT_CONTEXT_FALLBACK)

/** 保留同步公共导出，内容来源于独立产品上下文资源。 */
export const NEXUM_PRODUCT_CONTEXT = loadedProductContext

/**
 * 按需读取当前产品上下文。
 *
 * @param resourceURL - 可选的产品上下文资源地址
 * @returns 产品上下文文本
 */
export function loadNexumProductContext(resourceURL: URL = productContextResource): Promise<string> {
  return loadNexumPromptResource(resourceURL, PRODUCT_CONTEXT_FALLBACK)
}
