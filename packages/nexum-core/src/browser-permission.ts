import type { BrowserAction } from "@nexum/protocol"
import type { NexumBrowserPermissionPolicy, NexumBrowserPermissionRequest } from "./browser-port.js"

export type NexumBrowserPermissionOptions = {
  readonly allowedHosts?: readonly string[]
  readonly allowFileURLs?: boolean
  readonly allowExternalHosts?: boolean
}

export function createNexumBrowserPermissionPolicy(options: NexumBrowserPermissionOptions = {}): NexumBrowserPermissionPolicy {
  const allowedHosts = new Set(options.allowedHosts ?? [])
  return {
    authorize: (input) => authorizeAction(input, allowedHosts, options),
  }
}

function authorizeAction(
  input: NexumBrowserPermissionRequest,
  allowedHosts: Set<string>,
  options: NexumBrowserPermissionOptions,
): boolean {
  if (input.action.type !== "navigate") return true
  const url = parseURL(input.action.url)
  if (!url) return false
  if (url.protocol === "file:") return options.allowFileURLs === true
  if (url.protocol !== "http:" && url.protocol !== "https:") return false
  if (options.allowExternalHosts === true) return true
  return allowedHosts.has(url.hostname) || allowedHosts.has(url.host)
}

function parseURL(value: string): URL | undefined {
  if (!URL.canParse(value)) return undefined
  return new URL(value)
}

export type NexumBrowserNavigationAction = Extract<BrowserAction, { readonly type: "navigate" }>
