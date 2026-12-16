import { lookup as dnsLookup } from "node:dns/promises"
import type { NexumFetch } from "@nexum/core"
import { NexumWebError, type NexumWebFetchInput, type NexumWebFetchProvider, type NexumWebFetchResult, type NexumWebProviderRequestContext } from "@nexum/web"

export type NexumDNSLookup = (hostname: string) => Promise<readonly string[]>

export interface HttpWebFetchProviderOptions {
  readonly fetch?: NexumFetch
  readonly lookup?: NexumDNSLookup
  readonly timeoutMs?: number
  readonly maxBytes?: number
  readonly maxChars?: number
  readonly maxRedirects?: number
}

const DEFAULT_TIMEOUT_MS = 10_000
const DEFAULT_MAX_BYTES = 2_000_000
const DEFAULT_MAX_CHARS = 50_000
const DEFAULT_MAX_REDIRECTS = 5

export class HttpWebFetchProvider implements NexumWebFetchProvider {
  readonly id = "http-fetch"
  readonly #fetch: NexumFetch
  readonly #lookup: NexumDNSLookup
  readonly #timeoutMs: number
  readonly #maxBytes: number
  readonly #maxChars: number
  readonly #maxRedirects: number

  constructor(options: HttpWebFetchProviderOptions = {}) {
    this.#fetch = options.fetch ?? fetch
    this.#lookup = options.lookup ?? defaultLookup
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.#maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
    this.#maxChars = options.maxChars ?? DEFAULT_MAX_CHARS
    this.#maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS
  }

  async fetch(input: NexumWebFetchInput, context: NexumWebProviderRequestContext): Promise<NexumWebFetchResult> {
    const maxChars = input.maxChars ?? this.#maxChars
    if (maxChars <= 0 || maxChars > this.#maxChars) throw new NexumWebError("invalid_input", "Web 读取字符上限无效")
    let currentURL = parseTarget(input.url)
    let redirects = 0

    while (true) {
      await assertSafeTarget(currentURL, this.#lookup, context.signal, this.#timeoutMs)
      const response = await request(this.#fetch, currentURL, context, this.#timeoutMs)
      if (isRedirect(response.status)) {
        if (redirects >= this.#maxRedirects) throw new NexumWebError("upstream_error", "Web 读取重定向次数过多")
        const location = response.headers.get("location")
        if (!location) throw new NexumWebError("upstream_error", "Web 读取重定向缺少目标")
        currentURL = parseTarget(new URL(location, currentURL).toString())
        redirects += 1
        continue
      }
      if (!response.ok) throw new NexumWebError("upstream_error", "Web 读取上游返回失败")
      const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase()
      if (!contentType || !isReadableContentType(contentType)) throw new NexumWebError("unsupported_content_type", "Web 读取内容类型不支持")
      const body = await readBoundedBody(response, this.#maxBytes)
      const rawText = new TextDecoder().decode(body.bytes)
      const cleanedText = contentType === "text/html" || contentType === "application/xhtml+xml" ? stripHtml(rawText) : rawText
      const text = limitText(cleanedText, maxChars)
      context.onActivity?.()
      return {
        providerID: this.id,
        url: currentURL.toString(),
        text,
        contentType,
        truncated: body.truncated || cleanedText.length > maxChars,
      }
    }
  }
}

async function request(fetcher: NexumFetch, url: URL, context: NexumWebProviderRequestContext, timeoutMs: number): Promise<Response> {
  if (context.signal?.aborted) throw new NexumWebError("cancelled", "Web 读取已取消")
  const controller = new AbortController()
  let timedOut = false
  const abortFromCaller = () => controller.abort()
  context.signal?.addEventListener("abort", abortFromCaller, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  try {
    return await fetcher(url, {
      headers: { accept: "text/html, text/plain, application/xhtml+xml, application/json" },
      redirect: "manual",
      signal: controller.signal,
    })
  } catch (error) {
    if (timedOut) throw new NexumWebError("timeout", "Web 读取超时", error)
    if (context.signal?.aborted) throw new NexumWebError("cancelled", "Web 读取已取消", error)
    throw new NexumWebError("upstream_error", "Web 读取上游不可用", error)
  } finally {
    clearTimeout(timer)
    context.signal?.removeEventListener("abort", abortFromCaller)
  }
}

async function assertSafeTarget(url: URL, lookup: NexumDNSLookup, signal: AbortSignal | undefined, timeoutMs: number): Promise<void> {
  if (signal?.aborted) throw new NexumWebError("cancelled", "Web 读取已取消")
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || (url.port && url.port !== "80" && url.port !== "443")) {
    throw new NexumWebError("unsafe_target", "Web 读取目标不安全")
  }
  if (isUnsafeAddress(url.hostname)) throw new NexumWebError("unsafe_target", "Web 读取目标不安全")
  let addresses: readonly string[]
  try {
    addresses = await withTimeout(lookup(url.hostname), signal, timeoutMs)
  } catch (error) {
    throw new NexumWebError("upstream_error", "Web 读取目标无法解析", error)
  }
  if (addresses.length === 0 || addresses.some(isUnsafeAddress)) throw new NexumWebError("unsafe_target", "Web 读取目标不安全")
}

async function withTimeout<T>(operation: Promise<T>, signal: AbortSignal | undefined, timeoutMs: number): Promise<T> {
  if (signal?.aborted) throw new NexumWebError("cancelled", "Web 读取已取消")
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NexumWebError("timeout", "Web 读取目标解析超时")), timeoutMs)
  })
  const cancelled = signal
    ? new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new NexumWebError("cancelled", "Web 读取已取消")), { once: true }))
    : undefined
  try {
    return await Promise.race([operation, timeout, cancelled].filter((item): item is Promise<T> => Boolean(item)))
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function defaultLookup(hostname: string): Promise<readonly string[]> {
  return (await dnsLookup(hostname, { all: true, verbatim: true })).map((item) => item.address)
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<{ readonly bytes: Uint8Array; readonly truncated: boolean }> {
  if (!response.body) {
    const bytes = new TextEncoder().encode(await response.text())
    return { bytes: bytes.slice(0, maxBytes), truncated: bytes.length > maxBytes }
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  let truncated = false
  while (true) {
    const next = await reader.read()
    if (next.done) break
    const remaining = maxBytes - total
    if (remaining <= 0) {
      truncated = true
      await reader.cancel()
      break
    }
    const chunk = next.value.slice(0, remaining)
    chunks.push(chunk)
    total += chunk.length
    if (chunk.length < next.value.length) {
      truncated = true
      await reader.cancel()
      break
    }
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return { bytes, truncated }
}

function parseTarget(value: string): URL {
  try {
    return new URL(value)
  } catch (error) {
    throw new NexumWebError("invalid_input", "Web 读取 URL 无效", error)
  }
}

function isReadableContentType(contentType: string): boolean {
  return contentType.startsWith("text/") || contentType === "application/json" || contentType === "application/xml" || contentType === "application/xhtml+xml"
}

function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308
}

function limitText(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars) : text
}

function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim()
}

function isUnsafeAddress(address: string): boolean {
  const value = address.replace(/^\[|\]$/g, "").toLowerCase()
  if (value === "localhost" || value.endsWith(".localhost") || value === "::" || value === "::1") return true
  if (value.includes(":")) {
    if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb")) return true
    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1]
    return mapped ? isUnsafeIPv4(mapped) : false
  }
  return isUnsafeIPv4(value)
}

function isUnsafeIPv4(address: string): boolean {
  const parts = address.split(".").map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const first = parts[0] ?? -1
  const second = parts[1] ?? -1
  return first === 0 || first === 10 || first === 127 || (first === 100 && second >= 64 && second <= 127) || (first === 169 && second === 254) || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) || first >= 224
}
