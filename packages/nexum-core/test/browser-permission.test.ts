import { expect, test } from "bun:test"
import { createNexumBrowserPermissionPolicy } from "../src/browser-permission.ts"
import type { BrowserAction, BrowserSession } from "@nexum/protocol"

const session: BrowserSession = {
  id: "browser-session-001",
  workspaceID: "workspace_001",
  backend: "headless-local",
  status: "ready",
  createdAt: "2026-12-20T00:00:00.000Z",
}

test("浏览器权限默认只允许显式配置的本地域名", () => {
  const policy = createNexumBrowserPermissionPolicy({ allowedHosts: ["localhost"] })
  expect(policy.authorize({ session, action: navigate("http://localhost:3000") })).toBe(true)
  expect(policy.authorize({ session, action: navigate("https://example.com") })).toBe(false)
  expect(policy.authorize({ session, action: navigate("file:///tmp/index.html") })).toBe(false)
})

test("浏览器权限可显式放开 file URL 与外部域名", () => {
  const policy = createNexumBrowserPermissionPolicy({ allowFileURLs: true, allowExternalHosts: true })
  expect(policy.authorize({ session, action: navigate("file:///tmp/index.html") })).toBe(true)
  expect(policy.authorize({ session, action: navigate("https://example.com") })).toBe(true)
})

test("非导航 action 不被导航域名策略误拒绝", () => {
  const policy = createNexumBrowserPermissionPolicy()
  const action: BrowserAction = {
    type: "screenshot",
    actionID: "action_001",
    pageID: "browser-page-001",
  }
  expect(policy.authorize({ session, action })).toBe(true)
})

function navigate(url: string): Extract<BrowserAction, { readonly type: "navigate" }> {
  return {
    type: "navigate",
    actionID: `action-${url}`,
    pageID: "browser-page-001",
    url,
  }
}
