import type {
  BrowserAction,
  BrowserActionResult,
  BrowserBackendDescriptor,
  BrowserDiagnostic,
  BrowserDiagnosticInput,
  BrowserConsoleMessage,
  BrowserLoginInput,
  BrowserLoginResult,
  BrowserNetworkRequest,
  BrowserObservation,
  BrowserObserveInput,
  BrowserPage,
  BrowserPageCreateInput,
  BrowserSession,
  BrowserSessionCreateInput,
  BrowserErrorCode,
  BrowserEvent,
  BrowserRequestInput,
  BrowserRequestResult,
} from "@nexum/protocol"

export type NexumBrowserCallerContext = {
  readonly callerSessionID?: string
  readonly workspaceID?: string
}

export type NexumBrowserBackend = {
  readonly descriptor: BrowserBackendDescriptor
  readonly close?: () => Promise<void>
  readonly createSession: (input: BrowserSessionCreateInput & { readonly sessionID: string }) => Promise<void>
  readonly closeSession: (sessionID: string) => Promise<void>
  readonly createPage: (
    session: BrowserSession,
    input: BrowserPageCreateInput & { readonly pageID: string },
  ) => Promise<Omit<BrowserPage, "id" | "browserSessionID">>
  readonly closePage?: (session: BrowserSession, page: BrowserPage) => Promise<void>
  readonly observe: (
    session: BrowserSession,
    page: BrowserPage,
    input: BrowserObserveInput,
  ) => Promise<Omit<BrowserObservation, "observationID" | "revision">>
  readonly act: (
    session: BrowserSession,
    page: BrowserPage,
    action: BrowserAction,
  ) => Promise<Omit<BrowserActionResult, "actionID" | "pageID">>
  readonly diagnostics?: (
    session: BrowserSession,
    page: BrowserPage,
    input: BrowserDiagnosticInput,
  ) => Promise<readonly BrowserDiagnostic[]>
  readonly consoleMessages?: (session: BrowserSession, page: BrowserPage, limit: number) => Promise<readonly BrowserConsoleMessage[]>
  readonly networkRequests?: (session: BrowserSession, page: BrowserPage, limit: number) => Promise<readonly BrowserNetworkRequest[]>
  readonly request?: (session: BrowserSession, page: BrowserPage, input: BrowserRequestInput) => Promise<BrowserRequestResult>
  readonly login?: (session: BrowserSession, page: BrowserPage, input: BrowserLoginInput) => Promise<BrowserLoginResult>
  readonly profileStatus?: (session: BrowserSession) => Promise<{ readonly authenticated: boolean; readonly profileID?: string }>
  readonly clearProfile?: (session: BrowserSession) => Promise<void>
}

export type NexumBrowserPermissionRequest = {
  readonly session: BrowserSession
  readonly page?: BrowserPage
  readonly action: BrowserAction
}

export type NexumBrowserRequestPermissionRequest = {
  readonly session: BrowserSession
  readonly page: BrowserPage
  readonly request: BrowserRequestInput
}

export type NexumBrowserLoginPermissionRequest = {
  readonly session: BrowserSession
  readonly page: BrowserPage
  readonly credentialRef: string
}

export interface NexumBrowserPermissionPolicy {
  readonly authorize: (input: NexumBrowserPermissionRequest) => boolean | Promise<boolean>
  readonly authorizeRequest?: (input: NexumBrowserRequestPermissionRequest) => boolean | Promise<boolean>
  readonly authorizeLogin?: (input: NexumBrowserLoginPermissionRequest) => boolean | Promise<boolean>
}

export type NexumBrowserEventSink = {
  readonly publish: (event: BrowserEvent) => Promise<void>
}

export class NexumBrowserError extends Error {
  constructor(
    readonly code: BrowserErrorCode,
    message: string,
    readonly resourceID?: string,
  ) {
    super(message)
    this.name = "NexumBrowserError"
  }
}
