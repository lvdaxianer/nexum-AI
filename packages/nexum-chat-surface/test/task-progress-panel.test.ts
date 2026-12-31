import { afterAll, beforeAll, expect, test } from "bun:test"
import { existsSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { chromium, type Browser, type Page } from "@playwright/test"
import { createServer, type ViteDevServer } from "vite"
import solid from "vite-plugin-solid"
import type { NexumOrchestrationState } from "../src/index.ts"

const root = join(import.meta.dir, "..")
const fixturePath = join(root, "__task_progress_test_fixture.tsx")
const fixtureUrl = `/${fixturePath.split("/").pop()}`
const now = "2026-12-31T03:00:00.000Z"

const initialProgress: NexumOrchestrationState = {
  planID: "plan-ui",
  state: "running",
  totalTasks: 6,
  verifiedTasks: 2,
  completedTasks: 2,
  runningTasks: 1,
  queuedTasks: 2,
  blockedTasks: 1,
  failedTasks: 1,
  activeChildren: 1,
  queuedChildren: 2,
  failedChildren: 1,
  updatedAt: now,
  tasks: [
    { id: "task-1", title: "梳理会话状态与事件契约", status: "completed", dependsOn: [], updatedAt: now },
    { id: "task-2", title: "实现服务端任务快照聚合", status: "completed", dependsOn: ["task-1"], updatedAt: now },
    { id: "task-3", title: "接入任务进度面板与实时事件", status: "running", activity: "正在执行面板增量合并测试", dependsOn: ["task-1", "task-2"], updatedAt: now },
    { id: "task-4", title: "补充暗色主题与窄屏回归验证", status: "blocked", dependsOn: ["task-3"], updatedAt: now },
    { id: "task-5", title: "校验跨会话恢复游标边界", status: "failed", dependsOn: ["task-2"], updatedAt: now },
    { id: "task-6", title: "整理变更说明与发布清单", status: "queued", dependsOn: ["task-3"], updatedAt: now },
  ],
}

let server: ViteDevServer
let browser: Browser
let port = 0

beforeAll(async () => {
  const fixtureSource = `
    import { render } from "solid-js/web"
    import { ChatSurface } from ${JSON.stringify(join(root, "src/chat-surface.tsx"))}
    import ${JSON.stringify(join(root, "src/styles.css"))}

    const sessionID = "session_task_progress"
    let plan = ${JSON.stringify(initialProgress)}
    let sequence = 0
    const theme = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light"
    const adapter = {
      async loadHistory() {
        return {
          messages: [
            { index: 1, message: { role: "user", content: "展示任务进度看板" } },
            { index: 2, message: { role: "assistant", content: "任务正在并行推进，可通过下方入口查看。" } },
          ],
          total: 2,
          hasMore: false,
          snapshotID: "snapshot-ui",
        }
      },
      async loadState() {
        return {
          session: { id: sessionID, name: "任务进度", directory: "/workspace", status: "running", mode: "build", createdAt: ${JSON.stringify(now)}, updatedAt: ${JSON.stringify(now)} },
          canContinue: false,
          canCancel: true,
          pendingPermissions: [],
          pendingQuestions: [],
          orchestrations: [plan],
          lastSequence: sequence,
        }
      },
      subscribeEvents(input) {
        return (async function* () {
          const queue = []
          let wake
          window.__emitTaskProgress = (next) => {
            sequence += 1
            queue.push({
              eventID: "event_progress_" + sequence,
              runID: "run_progress",
              type: "orchestration.task.updated",
              sessionID,
              sequence,
              occurredAt: ${JSON.stringify(now)},
              data: { progress: next },
            })
            wake?.()
          }
          input.signal?.addEventListener("abort", () => wake?.(), { once: true })
          while (!input.signal?.aborted) {
            if (queue.length === 0) await new Promise((resolve) => { wake = resolve })
            wake = undefined
            while (queue.length > 0) yield queue.shift()
          }
        })()
      },
      async listSkills() { return [] },
      async sendMessage() {},
      async replyPermission() {},
      async replyQuestion() {},
      async cancelQuestion() {},
      async cancelRun() {},
      async continueRun() {},
    }
    document.body.style.margin = "0"
    document.body.style.padding = "20px"
    document.body.style.background = theme === "dark" ? "#0b1017" : "#eef2f6"
    const rootElement = document.getElementById("root")
    rootElement.style.height = "calc(100vh - 40px)"
    rootElement.style.maxWidth = "1080px"
    rootElement.style.margin = "0 auto"
    render(() => <ChatSurface sessionID={sessionID} adapter={adapter} locale="zh-CN" theme={theme} title="任务看板测试" />, rootElement)
  `

  server = await createServer({
    configFile: false,
    root,
    plugins: [
      solid(),
      {
        name: "task-progress-panel-fixture",
        configureServer(viteServer) {
          viteServer.middlewares.use("/__task-progress-test.html", (_req, res) => {
            res.statusCode = 200
            res.setHeader("Content-Type", "text/html; charset=utf-8")
            res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="${fixtureUrl}"></script></body></html>`)
          })
        },
        resolveId(id) {
          if (id === fixtureUrl || id === fixturePath) return fixturePath
          return undefined
        },
        load(id) {
          return id === fixturePath ? fixtureSource : undefined
        },
      },
    ],
    server: { port: 0, host: "127.0.0.1" },
    logLevel: "error",
  })
  await server.listen()
  const address = server.httpServer?.address()
  port = typeof address === "object" && address ? address.port : 0
  browser = await launchChromium()
}, 60_000)

afterAll(async () => {
  await browser?.close()
  await server?.close()
})

test("桌面看板默认收起、状态与依赖清晰，展开不遮挡输入框且支持实时更新与关闭路径", async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } })
  try {
    await page.goto(`http://127.0.0.1:${port}/__task-progress-test.html`)
    const trigger = page.locator(".nexum-chat-task-progress-trigger")
    await trigger.waitFor({ state: "visible", timeout: 15_000 })
    expect(await trigger.getAttribute("aria-expanded")).toBe("false")
    expect(await page.locator(".nexum-chat-task-progress-panel").count()).toBe(0)

    const collapsedGap = await page.evaluate(() => {
      const triggerBox = document.querySelector(".nexum-chat-task-progress-trigger")!.getBoundingClientRect()
      const composerBox = document.querySelector(".nexum-chat-composer-card")!.getBoundingClientRect()
      return composerBox.top - triggerBox.bottom
    })
    expect(collapsedGap).toBeGreaterThan(8)

    await trigger.click()
    expect(await trigger.getAttribute("aria-expanded")).toBe("true")
    const progressbar = page.getByRole("progressbar")
    expect(await progressbar.getAttribute("aria-valuenow")).toBe("2")
    expect(await progressbar.getAttribute("aria-valuemax")).toBe("6")
    expect(await page.locator(".nexum-chat-task-progress-label").allTextContents()).toEqual(["已完成", "已完成", "运行中", "已阻塞", "失败", "排队中"])

    const runningRow = page.locator('[data-task-id="task-3"]')
    expect(await runningRow.getAttribute("class")).toContain("is-running")
    expect(await runningRow.locator(".is-activity").textContent()).toContain("增量合并测试")
    expect(await runningRow.locator(".is-deps").textContent()).toContain("依赖：梳理会话状态与事件契约")
    expect(await runningRow.locator(".is-deps").textContent()).not.toContain("当前执行")
    expect(await page.locator('[data-task-id="task-1"] .is-deps').count()).toBe(0)
    expect(await page.locator('[data-task-id="task-4"] .nexum-chat-task-progress-label').textContent()).toBe("已阻塞")
    expect(await page.locator('[data-task-id="task-5"] .nexum-chat-task-progress-label').textContent()).toBe("失败")

    const panelClearOfComposer = await page.evaluate(() => {
      const panelBox = document.querySelector(".nexum-chat-task-progress")!.getBoundingClientRect()
      const composerBox = document.querySelector(".nexum-chat-composer-card")!.getBoundingClientRect()
      const send = document.querySelector(".nexum-chat-primary.is-send")!
      const sendBox = send.getBoundingClientRect()
      return {
        clear: panelBox.bottom < composerBox.top,
        sendHit: send.contains(document.elementFromPoint(sendBox.left + sendBox.width / 2, sendBox.top + sendBox.height / 2)),
      }
    })
    expect(panelClearOfComposer).toEqual({ clear: true, sendHit: true })

    const listHandle = await page.locator(".nexum-chat-task-progress-list").elementHandle()
    await page.waitForFunction(() => typeof (window as unknown as Record<string, unknown>).__emitTaskProgress === "function")
    await page.evaluate((completedPlan) => (window as unknown as { __emitTaskProgress: (value: unknown) => void }).__emitTaskProgress(completedPlan), {
      ...initialProgress,
      completedTasks: 3,
      verifiedTasks: 3,
      runningTasks: 0,
      updatedAt: "2026-12-31T03:01:00.000Z",
      tasks: initialProgress.tasks!.map((task) => task.id === "task-3"
        ? { ...task, status: "completed" as const, updatedAt: "2026-12-31T03:01:00.000Z" }
        : task),
    })
    await expectText(page, ".nexum-chat-task-progress-count", "3 / 6")
    expect(await progressbar.getAttribute("aria-valuenow")).toBe("3")
    expect(await page.locator('[data-task-id="task-3"]').getAttribute("class")).toContain("is-completed")
    expect(await page.evaluate((node) => node === document.querySelector(".nexum-chat-task-progress-list"), listHandle)).toBe(true)
    await listHandle?.dispose()

    await page.keyboard.press("Escape")
    expect(await trigger.getAttribute("aria-expanded")).toBe("false")
    await trigger.click()
    expect(await trigger.getAttribute("aria-expanded")).toBe("true")
    await page.locator(".nexum-chat-header h2").click()
    expect(await trigger.getAttribute("aria-expanded")).toBe("false")
  } finally {
    await page.close()
  }
}, 30_000)

test("窄屏暗色看板展开时不横向溢出、不遮挡发送按钮且列表独立滚动", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 560 } })
  const page: Page = await context.newPage()
  try {
    await page.goto(`http://127.0.0.1:${port}/__task-progress-test.html?theme=dark`)
    await page.locator(".nexum-chat-task-progress-trigger").click()
    await page.locator(".nexum-chat-task-progress-panel").waitFor({ state: "visible" })

    const layout = await page.evaluate(() => {
      const surface = document.querySelector(".nexum-chat-surface")!.getBoundingClientRect()
      const card = document.querySelector(".nexum-chat-task-progress")!.getBoundingClientRect()
      const composer = document.querySelector(".nexum-chat-composer-card")!.getBoundingClientRect()
      const send = document.querySelector(".nexum-chat-primary.is-send")!
      const sendBox = send.getBoundingClientRect()
      const list = document.querySelector(".nexum-chat-task-progress-panel") as HTMLElement
      const beforeTop = list.getBoundingClientRect().top
      list.scrollTop = 120
      return {
        fitsHorizontally: card.left >= surface.left && card.right <= surface.right + 1,
        aboveComposer: card.bottom <= composer.top,
        sendHit: send.contains(document.elementFromPoint(sendBox.left + sendBox.width / 2, sendBox.top + sendBox.height / 2)),
        noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        listScrollable: list.scrollHeight > list.clientHeight && list.scrollTop > 0,
        listTopUnchanged: Math.abs(list.getBoundingClientRect().top - beforeTop) < 1,
      }
    })
    expect(layout).toEqual({
      fitsHorizontally: true,
      aboveComposer: true,
      sendHit: true,
      noPageOverflow: true,
      listScrollable: true,
      listTopUnchanged: true,
    })
  } finally {
    await context.close()
  }
}, 30_000)

async function expectText(page: Page, selector: string, text: string) {
  await page.waitForFunction(({ selector: target, text: expected }) => document.querySelector(target)?.textContent?.trim() === expected, { selector, text })
}

async function launchChromium(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true })
  } catch {
    return chromium.launch({ headless: true, executablePath: findLocalChromiumExecutable() })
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
    const fallback = join(cacheRoot, entry, "chrome-mac", "Chromium.app/Contents/MacOS/Chromium")
    if (existsSync(fallback)) return fallback
  }
  return undefined
}
