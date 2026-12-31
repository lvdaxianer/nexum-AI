/**
 * 本地文件系统和 Shell Host Adapter。
 */

import { mkdir, readdir, realpath, rm, stat, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, relative, resolve } from "node:path"
import { toNexumErrorInfo, type HostPort, type ToolResult } from "@nexum/core"

export interface LocalHostOptions {
  readonly shell?: string
  /** 兼容旧配置：同时作为空闲超时和最大执行时长。 */
  readonly timeoutMs?: number
  /** 一段时间没有 stdout/stderr 时终止 Shell。 */
  readonly idleTimeoutMs?: number
  /** 无论是否有输出，Shell 单次执行的硬上限。 */
  readonly maxExecutionMs?: number
  readonly cleanupTimeoutMs?: number
  readonly maxReadBytes?: number
  readonly maxWriteBytes?: number
  readonly maxOutputBytes?: number
  readonly maxSearchFiles?: number
  readonly maxSearchBytes?: number
}

export function createLocalHostAdapter(options: LocalHostOptions = {}): HostPort {
  const shell = options.shell ?? "sh"
  const legacyTimeout = normalizeTimeout(options.timeoutMs)
  const timeoutsDisabled = options.timeoutMs === 0 && options.idleTimeoutMs === undefined && options.maxExecutionMs === undefined
  const idleTimeoutMs = timeoutsDisabled || options.idleTimeoutMs === 0
    ? undefined
    : normalizeTimeout(options.idleTimeoutMs) ?? legacyTimeout ?? DEFAULT_SHELL_IDLE_TIMEOUT_MS
  const maxExecutionMs = timeoutsDisabled || options.maxExecutionMs === 0
    ? undefined
    : normalizeTimeout(options.maxExecutionMs) ?? legacyTimeout ?? DEFAULT_SHELL_MAX_EXECUTION_MS
  const cleanupTimeoutMs = normalizeTimeout(options.cleanupTimeoutMs) ?? DEFAULT_SHELL_CLEANUP_TIMEOUT_MS
  const maxReadBytes = normalizeLimit(options.maxReadBytes) ?? DEFAULT_MAX_READ_BYTES
  const maxWriteBytes = normalizeLimit(options.maxWriteBytes) ?? DEFAULT_MAX_WRITE_BYTES
  const maxOutputBytes = normalizeLimit(options.maxOutputBytes) ?? DEFAULT_MAX_OUTPUT_BYTES
  const maxSearchFiles = normalizeLimit(options.maxSearchFiles) ?? DEFAULT_MAX_SEARCH_FILES
  const maxSearchBytes = normalizeLimit(options.maxSearchBytes) ?? DEFAULT_MAX_SEARCH_BYTES
  return {
    async readText(input) {
      const path = await resourcePath(input.directory, input.path)
      if (!path) return { ok: false, output: "工具资源必须位于 Session 工作目录内" }
      try {
        const output = await readText(path, maxReadBytes)
        return output === undefined ? { ok: false, output: "read 工具输出超过大小限制" } : { ok: true, output }
      } catch {
        return { ok: false, output: "read 工具执行失败" }
      }
    },
    async writeText(input) {
      const path = await resourcePath(input.directory, input.path)
      if (!path) return { ok: false, output: "工具资源必须位于 Session 工作目录内" }
      if (typeof input.content !== "string") return { ok: false, output: "write 工具缺少 content" }
      if (Buffer.byteLength(input.content, "utf8") > maxWriteBytes) return { ok: false, output: "write 工具输入超过大小限制" }
      try {
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, input.content, "utf8")
        return { ok: true, output: "" }
      } catch {
        return { ok: false, output: "write 工具执行失败" }
      }
    },
    async deletePath(input) {
      const path = await resourcePath(input.directory, input.path)
      if (!path) return { ok: false, output: "工具资源必须位于 Session 工作目录内" }
      const root = await realpath(input.directory).catch(() => undefined)
      if (!root || path === root) return { ok: false, output: "delete 工具不允许删除 Session 工作目录" }
      try {
        const info = await stat(path)
        const recursive = input.recursive === true
        if (info.isDirectory() && !recursive) return { ok: false, output: "delete 工具删除目录必须显式设置 recursive=true" }
        await rm(path, { recursive, force: false })
        return { ok: true, output: "" }
      } catch {
        return { ok: false, output: "delete 工具执行失败" }
      }
    },
    async listDirectory(input) {
      const path = await resourcePath(input.directory, input.path)
      if (!path) return { ok: false, output: "工具资源必须位于 Session 工作目录内" }
      const limit = boundedRequestLimit(input.limit, DEFAULT_LIST_LIMIT)
      try {
        const entries = await readdir(path, { withFileTypes: true })
        const result = entries.slice(0, limit).map((entry) => ({ name: entry.name, type: entry.isDirectory() ? "directory" : "file" }))
        return { ok: true, output: JSON.stringify({ entries: result, truncated: entries.length > result.length }) }
      } catch {
        return { ok: false, output: "list 工具执行失败" }
      }
    },
    async searchText(input) {
      const path = await resourcePath(input.directory, input.path)
      if (!path) return { ok: false, output: "工具资源必须位于 Session 工作目录内" }
      if (typeof input.query !== "string" || !input.query) return { ok: false, output: "search 工具缺少 query" }
      const limit = boundedRequestLimit(input.limit, DEFAULT_SEARCH_LIMIT)
      try {
        const matches = await searchDirectory(path, input.query, limit, maxSearchFiles, maxSearchBytes)
        return { ok: true, output: JSON.stringify(matches) }
      } catch {
        return { ok: false, output: "search 工具执行失败" }
      }
    },
    async runShell(input) {
      if (typeof input.command !== "string" || !input.command.trim()) return { ok: false, output: "shell 工具缺少 command" }
      if (input.signal?.aborted) return toolFailure("shell 工具已取消", "cancelled")
      const child = Bun.spawn([shell, "-lc", input.command], {
        cwd: input.directory,
        stdout: "pipe",
        stderr: "pipe",
        detached: true,
      })
      return runShellProcess(child, input.signal, idleTimeoutMs, maxExecutionMs, cleanupTimeoutMs, maxOutputBytes, input.onActivity)
    },
  }
}

const DEFAULT_SHELL_IDLE_TIMEOUT_MS = 120_000
const DEFAULT_SHELL_MAX_EXECUTION_MS = 600_000
const DEFAULT_SHELL_CLEANUP_TIMEOUT_MS = 250
const DEFAULT_MAX_READ_BYTES = 1_048_576
const DEFAULT_MAX_WRITE_BYTES = 4_194_304
const DEFAULT_MAX_OUTPUT_BYTES = 1_048_576
const DEFAULT_MAX_SEARCH_FILES = 1_000
const DEFAULT_MAX_SEARCH_BYTES = 4_194_304
const DEFAULT_LIST_LIMIT = 500
const DEFAULT_SEARCH_LIMIT = 100
const OUTPUT_TRUNCATED_SUFFIX = "\n[输出已截断]"
type ShellTermination = "timeout" | "cancelled"
type ShellOutcome = { readonly type: "exit"; readonly exitCode: number } | { readonly type: ShellTermination }
type CapturedOutput = { readonly promise: Promise<string>; readonly value: () => string }

/**
 * 归一化 Shell 的可选时限。
 *
 * @param value - 原始毫秒值
 * @returns 正整数毫秒或未启用
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function normalizeTimeout(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined
  return Math.max(1, Math.floor(value))
}

/**
 * 归一化文件和输出的大小上限。
 *
 * @param value - 原始字节数
 * @returns 正整数上限或未启用
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function normalizeLimit(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined
  return Math.max(1, Math.floor(value))
}

/**
 * 将客户端 limit 收敛到 Host 的固定上限。
 *
 * @param value - 客户端传入的 limit
 * @param fallback - Host 的最大允许值
 * @returns 有界的请求数量
 * @author lvdaxianer@yeah.net
 */
function boundedRequestLimit(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? Math.min(value, fallback) : fallback
}

/**
 * 等待 Shell 正常退出、超时或外部取消。
 *
 * @param child - 已启动的 Shell 子进程
 * @param signal - 外部取消信号
 * @param idleTimeoutMs - 无输出活动的空闲时限
 * @param maxExecutionMs - 总执行硬上限
 * @param onActivity - 注册 Shell 活动回调
 * @returns Shell 的生命周期结果
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
async function waitForShellOutcome(
  child: Bun.ReadableSubprocess,
  signal: AbortSignal | undefined,
  idleTimeoutMs: number | undefined,
  maxExecutionMs: number | undefined,
  onActivity: (reset: () => void) => void,
): Promise<ShellOutcome> {
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let maxExecutionTimer: ReturnType<typeof setTimeout> | undefined
  let abort: (() => void) | undefined
  const termination = new Promise<ShellTermination>((resolve) => {
    let settled = false
    const settle = (reason: ShellTermination) => {
      if (settled) return
      settled = true
      resolve(reason)
    }
    const resetIdleTimer = () => {
      if (settled) return
      if (idleTimer) clearTimeout(idleTimer)
      idleTimer = idleTimeoutMs === undefined ? undefined : setTimeout(() => settle("timeout"), idleTimeoutMs)
    }
    resetIdleTimer()
    maxExecutionTimer = maxExecutionMs === undefined ? undefined : setTimeout(() => settle("timeout"), maxExecutionMs)
    onActivity(resetIdleTimer)
    abort = () => settle("cancelled")
    signal?.addEventListener("abort", abort, { once: true })
  })
  const outcome = await Promise.race([
    child.exited.then((exitCode) => ({ type: "exit" as const, exitCode })),
    termination.then((type) => ({ type })),
  ])
  if (idleTimer) clearTimeout(idleTimer)
  if (maxExecutionTimer) clearTimeout(maxExecutionTimer)
  if (abort) signal?.removeEventListener("abort", abort)
  return outcome
}

/**
 * 结算 Shell 的输出、终止和最终工具结果。
 *
 * @param child - 已启动的 Shell 子进程
 * @param signal - 外部取消信号
 * @param idleTimeoutMs - 无输出活动的空闲时限
 * @param maxExecutionMs - 总执行硬上限
 * @param cleanupTimeoutMs - 进程清理时限
 * @returns 工具执行结果
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
async function runShellProcess(
  child: Bun.ReadableSubprocess,
  signal: AbortSignal | undefined,
  idleTimeoutMs: number | undefined,
  maxExecutionMs: number | undefined,
  cleanupTimeoutMs: number,
  maxOutputBytes: number,
  onActivity: (() => void) | undefined,
): Promise<ToolResult> {
  let resetShellActivity = () => {}
  const outcomePromise = waitForShellOutcome(child, signal, idleTimeoutMs, maxExecutionMs, (reset) => {
    resetShellActivity = reset
  })
  const stdout = captureOutput(child.stdout, maxOutputBytes, () => {
    onActivity?.()
    resetShellActivity()
  })
  const stderr = captureOutput(child.stderr, maxOutputBytes, () => {
    onActivity?.()
    resetShellActivity()
  })
  const outcome = await outcomePromise
  if (outcome.type === "exit") {
    const output = await readOutput(stdout, stderr, cleanupTimeoutMs)
    if (outcome.exitCode === 0) return { ok: true, output }
    return toolFailure(output, "tool_failed")
  }
  signalProcess(child, "SIGTERM")
  await Promise.race([child.exited, delay(cleanupTimeoutMs)])
  signalProcess(child, "SIGKILL")
  return toolFailure(await readOutput(stdout, stderr, cleanupTimeoutMs), outcome.type)
}

function toolFailure(output: string, kind: "timeout" | "cancelled" | "tool_failed"): ToolResult {
  const code = kind === "timeout" ? "NEXUM_TOOL_TIMEOUT" : kind === "cancelled" ? "NEXUM_RUN_CANCELLED" : "NEXUM_TOOL_ERROR"
  return {
    ok: false,
    output,
    errorCode: kind,
    status: kind === "tool_failed" ? "failed" : kind,
    error: toNexumErrorInfo(new Error("Tool execution failed"), { code, phase: "execute" }),
  }
}

/**
 * 向独立 Shell 进程组发送信号，失败时回退到直接子进程。
 *
 * @param child - Shell 子进程
 * @param signal - 终止信号
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function signalProcess(child: Bun.ReadableSubprocess, signal: "SIGTERM" | "SIGKILL"): void {
  try {
    process.kill(-child.pid, signal)
  } catch {
    child.kill(signal)
  }
}

/**
 * 在清理时限内读取 stdout 和 stderr，避免后台进程持有管道导致无限等待。
 *
 * @param stdout - stdout 读取 Promise
 * @param stderr - stderr 读取 Promise
 * @param timeoutMs - 读取兜底时限
 * @returns 合并并裁剪后的输出
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
async function readOutput(stdout: CapturedOutput, stderr: CapturedOutput, timeoutMs: number): Promise<string> {
  const result = await Promise.race([
    Promise.all([stdout.promise, stderr.promise]),
    delay(timeoutMs),
  ])
  return result instanceof Array ? `${result[0]}${result[1]}`.trim() : `${stdout.value()}${stderr.value()}`.trim()
}

/**
 * 增量捕获输出，保证清理超时时仍可返回已经读取的内容。
 *
 * @param stream - 子进程输出流
 * @param onActivity - 每次收到输出时调用
 * @returns 可等待且可读取当前内容的输出捕获器
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function captureOutput(stream: ReadableStream<Uint8Array>, maxBytes: number, onActivity: () => void): CapturedOutput {
  const chunks: string[] = []
  let outputBytes = 0
  let truncated = false
  const promise = (async () => {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) {
        if (!truncated) chunks.push(decoder.decode())
        return formatCapturedOutput(chunks, truncated)
      }
      onActivity()
      if (outputBytes >= maxBytes) {
        truncated = true
        continue
      }
      const remaining = maxBytes - outputBytes
      if (chunk.value.byteLength > remaining) {
        chunks.push(decoder.decode(chunk.value.slice(0, remaining)))
        outputBytes = maxBytes
        truncated = true
        continue
      }
      chunks.push(decoder.decode(chunk.value, { stream: true }))
      outputBytes += chunk.value.byteLength
    }
  })()
  return { promise, value: () => formatCapturedOutput(chunks, truncated) }
}

/**
 * 格式化有限输出，并明确告知调用方内容已经被裁剪。
 *
 * @param chunks - 已保留的输出片段
 * @param truncated - 是否发生裁剪
 * @returns 有界的工具输出
 */
function formatCapturedOutput(chunks: readonly string[], truncated: boolean): string {
  return `${chunks.join("")}${truncated ? OUTPUT_TRUNCATED_SUFFIX : ""}`
}

/**
 * 创建不会阻塞调用方的短暂等待。
 *
 * @param timeoutMs - 等待毫秒数
 * @returns 等待完成 Promise
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function delay(timeoutMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, timeoutMs))
}

async function resourcePath(directory: string, value: unknown): Promise<string | undefined> {
  if (typeof value !== "string" || !value.trim()) return undefined
  const root = await realpath(directory).catch(() => undefined)
  if (!root) return undefined
  const candidate = resolve(root, value)
  if (!isWithin(root, candidate)) return undefined
  const resolvedCandidate = await realpath(candidate).catch(() => undefined)
  if (resolvedCandidate) return isWithin(root, resolvedCandidate) ? resolvedCandidate : undefined
  const existingParent = await nearestExistingPath(dirname(candidate))
  return existingParent && isWithin(root, existingParent) ? candidate : undefined
}

/**
 * 查找路径上最近的真实目录，用于校验尚未创建的写入目标。
 *
 * @param path - 待检查路径
 * @returns 最近的真实路径
 */
async function nearestExistingPath(path: string): Promise<string | undefined> {
  let current = path
  while (true) {
    const resolvedPath = await realpath(current).catch(() => undefined)
    if (resolvedPath) return resolvedPath
    const parent = dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

/**
 * 判断路径是否位于真实工作目录内。
 *
 * @param root - 真实工作目录
 * @param path - 待检查路径
 * @returns 是否在工作目录内
 */
function isWithin(root: string, path: string): boolean {
  const relativePath = relative(root, path)
  return !isAbsolute(relativePath) && relativePath !== ".." && !relativePath.startsWith("..")
}

/**
 * 在读取过程中限制文件大小，避免一次性加载无界内容。
 *
 * @param path - 待读取文件
 * @param maxBytes - 最大字节数
 * @returns 文件内容，超限时返回 undefined
 */
async function readText(path: string, maxBytes: number): Promise<string | undefined> {
  const info = await stat(path)
  if (!info.isFile() || info.size > maxBytes) return undefined
  const chunks: string[] = []
  let totalBytes = 0
  const reader = Bun.file(path).stream().getReader()
  const decoder = new TextDecoder()
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) {
      chunks.push(decoder.decode())
      return chunks.join("")
    }
    totalBytes += chunk.value.byteLength
    if (totalBytes > maxBytes) {
      await reader.cancel()
      return undefined
    }
    chunks.push(decoder.decode(chunk.value, { stream: true }))
  }
}

/**
 * 在受限文件数和字节数内搜索文本文件。
 *
 * @param path - 搜索根路径
 * @param query - 待匹配文本
 * @param limit - 返回结果数量上限
 * @param maxFiles - 遍历文件数量上限
 * @param maxBytes - 读取字节总量上限
 * @returns 匹配结果和是否截断
 * @author lvdaxianer@yeah.net
 */
async function searchDirectory(
  path: string,
  query: string,
  limit: number,
  maxFiles: number,
  maxBytes: number,
): Promise<{ readonly matches: readonly { readonly path: string; readonly snippet: string }[]; readonly truncated: boolean }> {
  const matches: Array<{ readonly path: string; readonly snippet: string }> = []
  let files = 0
  let bytes = 0
  let truncated = false
  const visit = async (current: string): Promise<void> => {
    if (matches.length >= limit || files >= maxFiles || bytes >= maxBytes) {
      truncated = true
      return
    }
    const entries = await readdir(current, { withFileTypes: true })
    for (const entry of entries) {
      if (matches.length >= limit || files >= maxFiles || bytes >= maxBytes) {
        truncated = true
        return
      }
      const child = resolve(current, entry.name)
      if (entry.isDirectory()) {
        await visit(child)
        continue
      }
      if (!entry.isFile()) continue
      files += 1
      const info = await stat(child)
      if (info.size > maxBytes - bytes) {
        truncated = true
        continue
      }
      bytes += info.size
      const content = await readText(child, info.size)
      if (content === undefined || !content.includes(query)) continue
      const index = content.indexOf(query)
      matches.push({ path: relative(path, child) || ".", snippet: content.slice(Math.max(0, index - 80), index + query.length + 160) })
    }
  }
  const info = await stat(path)
  if (info.isDirectory()) await visit(path)
  if (info.isFile()) {
    const content = await readText(path, maxBytes)
    if (content?.includes(query)) {
      const index = content.indexOf(query)
      matches.push({ path: ".", snippet: content.slice(Math.max(0, index - 80), index + query.length + 160) })
    }
  }
  return { matches, truncated }
}
