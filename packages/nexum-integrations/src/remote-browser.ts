import type { BrowserBackend, BrowserBackendDescriptor } from "@nexum/protocol"
import type { NexumBrowserBackend } from "@nexum/core"

export interface NexumRemoteBrowserTransport extends Omit<NexumBrowserBackend, "descriptor"> {
  readonly descriptor: BrowserBackendDescriptor
}

export interface NexumRemoteBrowserOptions {
  readonly backend: Extract<BrowserBackend, "cdp-attach" | "headless-remote">
  readonly transport: NexumRemoteBrowserTransport
}

export function createRemoteBrowserBackend(options: NexumRemoteBrowserOptions): NexumBrowserBackend {
  return {
    ...options.transport,
    descriptor: {
      ...options.transport.descriptor,
      backend: options.backend,
    },
  }
}

export function createCdpBrowserBackend(transport: NexumRemoteBrowserTransport): NexumBrowserBackend {
  return createRemoteBrowserBackend({ backend: "cdp-attach", transport })
}

export function createHeadlessRemoteBrowserBackend(transport: NexumRemoteBrowserTransport): NexumBrowserBackend {
  return createRemoteBrowserBackend({ backend: "headless-remote", transport })
}
