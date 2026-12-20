/// <reference lib="dom" />

import { chromium, type Browser, type BrowserContext, type LaunchOptions, type Page } from "playwright"
import type {
  BrowserAction,
  BrowserArtifact,
  BrowserBackend,
  BrowserDiagnostic,
  BrowserObservation,
  BrowserSession,
} from "@nexum/protocol"
import type { NexumBrowserArtifactStore, NexumBrowserBackend } from "@nexum/core"

export type PlaywrightBrowserAdapterOptions = {
  readonly headed?: boolean
  readonly launchOptions?: LaunchOptions
  readonly artifactStore?: NexumBrowserArtifactStore
}

export type PlaywrightBrowserBackend = NexumBrowserBackend & {
  readonly close: () => Promise<void>
}

export function createPlaywrightBrowserBackend(options: PlaywrightBrowserAdapterOptions = {}): PlaywrightBrowserBackend {
  const headed = options.headed === true
  const backend: BrowserBackend = headed ? "headed-local" : "headless-local"
  const browsers = new Map<string, Browser>()
  const contexts = new Map<string, BrowserContext>()
  const pages = new Map<string, Page>()
  const elementRefs = new Map<string, Map<string, string>>()
  const consoleMessages = new Map<string, BrowserDiagnostic[]>()
  const networkFailures = new Map<string, BrowserDiagnostic[]>()

  return {
    descriptor: {
      backend,
      status: "available",
      headed,
      capabilities: [
        "browser.session.create",
        "browser.session.close",
        "browser.page.create",
        "browser.page.close",
        "browser.observe",
        "browser.navigate",
        "browser.click",
        "browser.fill",
        "browser.press",
        "browser.scroll",
        "browser.wait",
        "browser.screenshot",
        "browser.dom",
        "browser.accessibility",
        "browser.console",
        "browser.network",
      ],
    },
    createSession: async ({ sessionID }) => {
      const browser = await chromium.launch({ headless: !headed, ...options.launchOptions })
      browsers.set(sessionID, browser)
      contexts.set(sessionID, await browser.newContext())
    },
    closeSession: async (sessionID) => {
      const context = contexts.get(sessionID)
      await context?.close()
      await browsers.get(sessionID)?.close()
      contexts.delete(sessionID)
      browsers.delete(sessionID)
      for (const [pageID, page] of pages) {
        if (context && page.context() === context) pages.delete(pageID)
      }
    },
    createPage: async (session, input) => {
      const context = requireContext(contexts, session.id)
      const page = await context.newPage()
      const pageID = input.pageID
      pages.set(pageID, page)
      elementRefs.set(pageID, new Map())
      consoleMessages.set(pageID, [])
      networkFailures.set(pageID, [])
      page.on("console", (message) => {
        consoleMessages.get(pageID)?.push({
          kind: "console",
          level: message.type() === "error" ? "error" : "info",
          message: message.text(),
        })
      })
      page.on("requestfailed", (request) => {
        networkFailures.get(pageID)?.push({
          kind: "network",
          level: "error",
          message: request.failure()?.errorText ?? "Network request failed",
          metadata: { url: request.url(), method: request.method() },
        })
      })
      const url = input.url ?? "about:blank"
      if (url !== "about:blank") await page.goto(url)
      return {
        url: page.url(),
        status: "ready",
        ...(input.title ? { title: input.title } : {}),
        createdAt: new Date().toISOString(),
      }
    },
    closePage: async (_session, page) => {
      await pages.get(page.id)?.close()
      pages.delete(page.id)
      elementRefs.delete(page.id)
      consoleMessages.delete(page.id)
      networkFailures.delete(page.id)
    },
    observe: async (session, page, input) => {
      const livePage = requirePage(pages, session, page.id)
      const elements = await readElements(livePage)
      elementRefs.set(page.id, new Map(elements.flatMap((element) => element.selector ? [[element.ref, element.selector] as const] : [])))
      const artifacts = await captureObservationArtifacts(session.id, page.id, livePage, input, options.artifactStore)
      return {
        browserSessionID: session.id,
        pageID: page.id,
        url: livePage.url(),
        title: await livePage.title(),
        ...(input.includeAccessibility ? { accessibilityTree: await readAccessibility(livePage) } : {}),
        ...(artifacts.domRef ? { domRef: artifacts.domRef } : {}),
        ...(artifacts.screenshotRef ? { screenshotRef: artifacts.screenshotRef } : {}),
        elementRefs: elements,
        occurredAt: new Date().toISOString(),
      }
    },
    act: async (session, page, action) => {
      const livePage = requirePage(pages, session, page.id)
      const selector = "elementRef" in action && action.elementRef ? elementRefs.get(page.id)?.get(action.elementRef) : undefined
      if ("elementRef" in action && !selector) {
        return {
          status: "failed",
          error: { code: "browser_element_not_found", message: `Element 不存在：${action.elementRef}`, retryable: true },
          completedAt: new Date().toISOString(),
        }
      }
      await applyAction(livePage, action, selector, action.timeoutMs ?? 10_000)
      const screenshotRef = action.type === "screenshot" ? await captureScreenshot(session.id, page.id, livePage, options.artifactStore) : undefined
      return {
        status: "completed",
        ...(screenshotRef ? { screenshotRef } : {}),
        completedAt: new Date().toISOString(),
      }
    },
    diagnostics: async (session, page, input) => {
      requirePage(pages, session, page.id)
      return input.kinds.flatMap((kind) => {
        if (kind === "console") return consoleMessages.get(page.id) ?? []
        if (kind === "network") return networkFailures.get(page.id) ?? []
        return []
      })
    },
    close: async () => {
      await Promise.all([...contexts.values()].map((context) => context.close()))
      await Promise.all([...browsers.values()].map((browser) => browser.close()))
      contexts.clear()
      browsers.clear()
      pages.clear()
      elementRefs.clear()
      consoleMessages.clear()
      networkFailures.clear()
    },
  }
}

async function applyAction(page: Page, action: BrowserAction, selector: string | undefined, timeout: number): Promise<void> {
  if (action.type === "navigate") {
    await page.goto(action.url, { timeout })
    if (action.expectedUrl && page.url() !== action.expectedUrl) throw new Error(`Unexpected URL: ${page.url()}`)
    return
  }
  if (action.type === "screenshot") return
  if (action.type === "click") {
    await page.locator(selector!).click({ timeout })
    return
  }
  if (action.type === "fill") {
    await page.locator(selector!).fill(action.value, { timeout })
    return
  }
  if (action.type === "press") {
    await (selector ? page.locator(selector).press(action.key, { timeout }) : page.keyboard.press(action.key))
    return
  }
  if (action.type === "scroll") {
    await page.evaluate(({ direction, amount }) => window.scrollBy(0, direction === "down" ? amount : -amount), {
      direction: action.direction,
      amount: action.amount ?? 500,
    })
    return
  }
  if (action.type === "wait") {
    if (action.condition.type === "load") await page.waitForLoadState("load", { timeout })
    if (action.condition.type === "selector") await page.locator(action.condition.value).waitFor({ state: "visible", timeout })
    if (action.condition.type === "text") await page.getByText(action.condition.value).first().waitFor({ state: "visible", timeout })
    if (action.condition.type === "url") await page.waitForURL(action.condition.value, { timeout })
  }
}

async function readElements(page: Page): Promise<BrowserObservation["elementRefs"]> {
  return page.evaluate(() => [...document.querySelectorAll("button,a,input,textarea,select,[role]")].map((element, index) => ({
    ref: `@e${index + 1}`,
    role: element.getAttribute("role") ?? element.tagName.toLowerCase(),
    name: element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 120) ?? undefined,
    text: element.textContent?.trim().slice(0, 120) ?? undefined,
    selector: element.id ? `#${CSS.escape(element.id)}` : `${element.tagName.toLowerCase()}:nth-of-type(${index + 1})`,
  })))
}

async function readAccessibility(page: Page): Promise<string> {
  return page.locator("body").innerText()
}

async function captureObservationArtifacts(
  sessionID: string,
  pageID: string,
  page: Page,
  input: { readonly includeDOM?: boolean; readonly includeScreenshot?: boolean },
  store: NexumBrowserArtifactStore | undefined,
): Promise<{ readonly domRef?: string; readonly screenshotRef?: string }> {
  if (!store) return {}
  const domRef = input.includeDOM ? await saveArtifact(store, { browserSessionID: sessionID, pageID, kind: "dom", mediaType: "text/html", content: await page.content() }) : undefined
  const screenshotRef = input.includeScreenshot ? await saveArtifact(store, { browserSessionID: sessionID, pageID, kind: "screenshot", mediaType: "image/png", content: await page.screenshot() }) : undefined
  return { ...(domRef ? { domRef: domRef.contentRef } : {}), ...(screenshotRef ? { screenshotRef: screenshotRef.contentRef } : {}) }
}

async function captureScreenshot(sessionID: string, pageID: string, page: Page, store: NexumBrowserArtifactStore | undefined): Promise<string | undefined> {
  if (!store) return undefined
  const artifact = await saveArtifact(store, { browserSessionID: sessionID, pageID, kind: "screenshot", mediaType: "image/png", content: await page.screenshot() })
  return artifact.contentRef
}

async function saveArtifact(store: NexumBrowserArtifactStore, input: Parameters<NexumBrowserArtifactStore["save"]>[0]): Promise<BrowserArtifact> {
  return store.save(input)
}

function requireContext(contexts: Map<string, BrowserContext>, sessionID: string): BrowserContext {
  const context = contexts.get(sessionID)
  if (!context) throw new Error(`Browser session is not open: ${sessionID}`)
  return context
}

function requirePage(pages: Map<string, Page>, _session: BrowserSession, pageID: string): Page {
  const page = pages.get(pageID)
  if (!page) throw new Error(`Browser page is not open: ${pageID}`)
  return page
}
