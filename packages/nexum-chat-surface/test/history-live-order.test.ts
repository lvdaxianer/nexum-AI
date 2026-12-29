import { afterAll, beforeAll, expect, test } from "bun:test"
import { existsSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { chromium, type Browser, type Page } from "@playwright/test"
import { createServer, type ViteDevServer } from "vite"
import solid from "vite-plugin-solid"
import type { ChatItem } from "../src/chat-surface.tsx"
import type { ChatStateSnapshot, NexumSessionMessages } from "../src/index.ts"

type ChatSurfaceModule = typeof import("../src/chat-surface.tsx")
type HistoryEntries = NexumSessionMessages["messages"]

const baseTime = Date.parse("2026-12-29T03:00:00.000Z")

let server: ViteDevServer
let browser: Browser
let page: Page

beforeAll(async () => {
  server = await createServer({
    configFile: false,
    root: join(import.meta.dir, ".."),
    plugins: [solid()],
    server: { port: 0, host: "127.0.0.1" },
    logLevel: "error",
  })
  await server.listen()
  const address = server.httpServer?.address()
  const port = typeof address === "object" && address ? address.port : 0
  browser = await launchChromium()
  page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${port}/package.json`)
}, 60_000)

afterAll(async () => {
  await browser?.close()
  await server?.close()
})

test("最新历史页不包含 live user message 时，合并后仍排在 index 107 之前而非历史尾部", async () => {
  const liveUser = makeLiveUser("user:live96", "都 克隆完了是吧", baseTime)
  const latestPage = makePage(107, 121)

  const merged = await page.evaluate(async ({ liveUser, latestPage }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    return mod.orderChatItems(mod.mergeHistoryItems([liveUser], mod.historyItemsFromMessages(latestPage)))
  }, { liveUser, latestPage })

  const ids = merged.map((item) => item.id)
  expect(ids.indexOf("user:live96")).toBeGreaterThanOrEqual(0)
  expect(ids.indexOf("user:live96")).toBeLessThan(ids.indexOf("history:user:107"))
  expect(ids.indexOf("user:live96")).toBeLessThan(ids.indexOf("history:assistant:121"))
  expect(merged.every((item) => item.historyIndex !== undefined)).toBe(true)

  const liveAnchorItems: ChatItem[] = [
    makeLiveUser("user:live115", "消息 115", baseTime + 115_000),
    { id: "assistant:live121", kind: "assistant", title: "Agent", content: "Agent 最新回复", status: "completed", localTime: "12:01", at: baseTime + 121_000, runID: "run_121" },
  ]
  const withAnchors = await page.evaluate(async ({ current, latestPage }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    return mod.orderChatItems(mod.mergeHistoryItems(current, mod.historyItemsFromMessages(latestPage)))
  }, { current: [liveUser, ...liveAnchorItems], latestPage })
  const anchoredIDs = withAnchors.map((item) => item.id)
  expect(anchoredIDs.indexOf("user:live96")).toBeLessThan(anchoredIDs.indexOf("history:user:107"))
})

test("live message 后续被更早历史页加载到时去重并绑定 historyIndex 96", async () => {
  const liveUser = makeLiveUser("user:live96", "都 克隆完了是吧", baseTime)
  const latestPage = makePage(107, 121)
  const earlierPage = makePage(92, 106)

  const { beforeEarlierPage, merged } = await page.evaluate(async ({ liveUser, latestPage, earlierPage }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    const first = mod.mergeHistoryItems([liveUser], mod.historyItemsFromMessages(latestPage))
    return { beforeEarlierPage: first, merged: mod.mergeHistoryItems(first, mod.historyItemsFromMessages(earlierPage)) }
  }, { liveUser, latestPage, earlierPage })

  const beforeIDs = beforeEarlierPage.map((item) => item.id)
  expect(beforeIDs.indexOf("user:live96")).toBeLessThan(beforeIDs.indexOf("history:user:107"))
  const matchingUsers = merged.filter((item) => item.kind === "user" && (item.content === "都 克隆完了是吧" || item.sourceContent === "都 克隆完了是吧"))
  expect(matchingUsers).toHaveLength(1)
  expect(matchingUsers[0]).toMatchObject({ id: "user:live96", historyIndex: 96 })
  expect(merged.some((item) => item.id === "history:user:96")).toBe(false)
  const positions = merged.map((item) => item.historyIndex!)
  expect(positions).toEqual([...positions].sort((a, b) => a - b))
  const ids = merged.map((item) => item.id)
  expect(ids.indexOf("user:live96")).toBeLessThan(ids.indexOf("history:user:107"))
  expect(ids.indexOf("user:live96")).toBeGreaterThan(ids.indexOf("history:user:92"))
})

test("重复加载历史页不产生重复消息，已绑定 live user 不错误匹配其他页的同名消息", async () => {
  const liveUser = makeLiveUser("user:live96", "都 克隆完了是吧", baseTime)
  const latestPage = makePage(107, 121)
  const earlierPage = makePage(92, 106)
  const duplicateTextEarlierPage: HistoryEntries = [
    { index: 50, message: { role: "user", content: "都 克隆完了是吧" } },
    { index: 51, message: { role: "assistant", content: "更早的同名回答" } },
  ]

  const merged = await page.evaluate(async ({ liveUser, pages }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    let items: ChatItem[] = [liveUser]
    for (const pageMessages of pages) items = mod.mergeHistoryItems(items, mod.historyItemsFromMessages(pageMessages))
    return items
  }, { liveUser, pages: [latestPage, latestPage, earlierPage, earlierPage, latestPage, duplicateTextEarlierPage, earlierPage] })

  expect(merged.filter((item) => item.kind === "user" && item.sourceContent === "都 克隆完了是吧")).toHaveLength(2)
  const bound96 = merged.filter((item) => item.historyIndex === 96 && item.kind === "user")
  expect(bound96).toHaveLength(1)
  expect(bound96[0]?.id).toBe("user:live96")
  expect(merged.filter((item) => item.id === "history:user:50")).toHaveLength(1)
  expect(merged.map((item) => item.id).filter((id, index, ids) => ids.indexOf(id) !== index)).toEqual([])
  const indexes = merged.map((item) => item.historyIndex!)
  expect(indexes).toEqual([...indexes].sort((a, b) => a - b))
})

test("PWA 刷新和重新进入会话后顺序仍然正确，分页游标保持有效", async () => {
  const liveUser = makeLiveUser("user:live96", "都 克隆完了是吧", baseTime)
  const state = completedState()
  const latestPage = makePage(107, 121)
  const earlierPage = makePage(92, 106)

  const freshRefresh = await page.evaluate(async ({ latestPage, state }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    return mod.rebuildChatSnapshot({
      history: { messages: latestPage, total: 122, hasMore: true, nextBefore: 107, snapshotID: "snap_refresh", lastSequence: 200 },
      state,
      locale: "zh-CN",
    })
  }, { latestPage, state })
  expect(freshRefresh.hasMore).toBe(true)
  expect(freshRefresh.nextBefore).toBe(107)
  expect(freshRefresh.items.every((item) => item.historyIndex !== undefined)).toBe(true)

  const pagedAfterRefresh = await page.evaluate(async ({ current, earlierPage }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    return mod.mergeHistoryItems(current, mod.historyItemsFromMessages(earlierPage))
  }, { current: freshRefresh.items, earlierPage })
  const refreshIndexes = pagedAfterRefresh.map((item) => item.historyIndex!)
  expect(refreshIndexes).toEqual([...refreshIndexes].sort((a, b) => a - b))
  expect(refreshIndexes).toContain(96)

  const boundUser = { ...liveUser, historyIndex: 96 }
  for (const current of [[liveUser], [boundUser]]) {
    const recovered = await page.evaluate(async ({ current, latestPage, state }) => {
      const modulePath = "/src/chat-surface.tsx"
      const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
      return mod.rebuildChatSnapshot({
        history: { messages: latestPage, total: 122, hasMore: true, nextBefore: 107, snapshotID: "snap_recover", lastSequence: 200 },
        state,
        currentItems: current,
        locale: "zh-CN",
      })
    }, { current, latestPage, state })
    const ordered = recovered.items.map((item) => item.historyIndex!)
    expect(ordered).toEqual([...ordered].sort((a, b) => a - b))
    const target = recovered.items.filter((item) => item.kind === "user" && item.sourceContent === "都 克隆完了是吧")
    expect(target).toHaveLength(1)
    expect(recovered.items.indexOf(target[0]!)).toBeLessThan(recovered.items.findIndex((item) => item.id === "history:user:107"))
  }
})

test("正常历史分页合并保持升序，尾部新发送的乐观 prompt 不被插入历史页之前", async () => {
  const earlierPage = makePage(92, 106)
  const latestPage = makePage(107, 121)
  const newPrompt = makeLiveUser("user:new122", "刚发出的新问题", baseTime + 999_000)

  const result = await page.evaluate(async ({ earlierPage, latestPage, newPrompt }) => {
    const modulePath = "/src/chat-surface.tsx"
    const mod = (await import(/* @vite-ignore */ modulePath)) as unknown as ChatSurfaceModule
    const paged = mod.mergeHistoryItems(mod.historyItemsFromMessages(earlierPage), mod.historyItemsFromMessages(latestPage))
    const withNewPrompt = mod.mergeHistoryItems([...paged, newPrompt], mod.historyItemsFromMessages(latestPage))
    const pureHistory = mod.historyItemsFromMessages([...earlierPage, ...latestPage])
    return { paged, withNewPrompt, pureHistory }
  }, { earlierPage, latestPage, newPrompt })

  expect(result.paged).toEqual(result.pureHistory)
  expect(result.withNewPrompt.slice(0, -1)).toEqual(result.pureHistory)
  expect(result.withNewPrompt.at(-1)?.id).toBe("user:new122")
})

function makePage(start: number, end: number): HistoryEntries {
  return Array.from({ length: end - start + 1 }, (_, offset) => {
    const index = start + offset
    if (index === 121) return { index, message: { role: "assistant", content: "Agent 最新回复" } }
    return { index, message: { role: "user", content: index === 96 ? "都 克隆完了是吧" : `消息 ${index}` } }
  })
}

function makeLiveUser(id: string, content: string, at: number): ChatItem {
  return { id, kind: "user", title: "你", content, sourceContent: content, status: "completed", localTime: "12:00", at }
}

function completedState(): ChatStateSnapshot {
  return {
    session: {
      id: "session_order",
      name: "顺序回归",
      directory: "/tmp/nexum",
      status: "completed",
      mode: "build",
      createdAt: "2026-12-29T00:00:00.000Z",
      updatedAt: "2026-12-29T03:00:00.000Z",
    },
    canContinue: false,
    canCancel: false,
    pendingPermissions: [],
    pendingQuestions: [],
    lastSequence: 200,
  } satisfies ChatStateSnapshot
}

async function launchChromium(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true })
  } catch {
    const executablePath = findLocalChromiumExecutable()
    return chromium.launch({ headless: true, executablePath })
  }
}

function findLocalChromiumExecutable(): string | undefined {
  const fromEnv = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  const cacheRoot = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === "darwin" ? join(homedir(), "Library/Caches/ms-playwright") : join(homedir(), ".cache/ms-playwright"))
  const candidates = existsSync(cacheRoot) ? readdirSync(cacheRoot).filter((name) => name.startsWith("chromium-")).sort().reverse() : []
  for (const entry of candidates) {
    const platformFolder = process.platform === "darwin" ? "chrome-mac-arm64" : "chrome-linux64"
    const binaryName = process.platform === "darwin" ? "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" : "chrome"
    const candidate = join(cacheRoot, entry, platformFolder, binaryName)
    if (existsSync(candidate)) return candidate
    const fallbackFolder = process.platform === "darwin" ? "chrome-mac" : "chrome-linux64"
    const fallback = join(cacheRoot, entry, fallbackFolder, binaryName)
    if (existsSync(fallback)) return fallback
  }
  return undefined
}
