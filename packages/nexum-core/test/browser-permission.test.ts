import { expect, test } from "bun:test"
import { createNexumBrowserPermissionPolicy } from "../src/browser-permission.ts"
import type { BrowserAction, BrowserPage, BrowserRequestInput, BrowserSession } from "@nexum/protocol"

const session: BrowserSession = {
  id: "browser-session-001",
  workspaceID: "workspace_001",
  backend: "headless-local",
  status: "ready",
  createdAt: "2026-12-20T00:00:00.000Z",
}
const page: BrowserPage = {
  id: "browser-page-001",
  browserSessionID: session.id,
  url: "http://localhost:3000",
  status: "ready",
  createdAt: session.createdAt,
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

test("Browser request 复用 allowlist，login 默认拒绝并支持显式授权", () => {
  const request: BrowserRequestInput = { url: "http://localhost:3000/api", method: "GET" }
  const policy = createNexumBrowserPermissionPolicy({ allowedHosts: ["localhost"] })

  expect(policy.authorizeRequest?.({ session, page, request })).toBe(true)
  expect(policy.authorizeRequest?.({ session, page, request: { ...request, url: "https://external.example.com" } })).toBe(false)
  expect(policy.authorizeLogin?.({ session, page, credentialRef: "credential:example" })).toBe(false)

  const authorized = createNexumBrowserPermissionPolicy({
    authorizeLogin: ({ credentialRef }) => credentialRef === "credential:example",
  })
  expect(authorized.authorizeLogin?.({ session, page, credentialRef: "credential:example" })).toBe(true)
})

function navigate(url: string): Extract<BrowserAction, { readonly type: "navigate" }> {
  return {
    type: "navigate",
    actionID: `action-${url}`,
    pageID: "browser-page-001",
    url,
  }
}
