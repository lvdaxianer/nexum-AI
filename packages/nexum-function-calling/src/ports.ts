import type { NexumJsonObject, NexumToolResult } from "@nexum/protocol"

export type AttachmentResource = {
  readonly attachmentID: string
  readonly name: string
  readonly mime: string
  readonly sizeBytes: number
  readonly status: string
  readonly summary?: string
}

export type AttachmentMatch = {
  readonly attachmentID: string
  readonly locator: string
  readonly snippet: string
}

export type AttachmentReadResult = {
  readonly attachmentID: string
  readonly offset: number
  readonly content: string
  readonly eof: boolean
  readonly nextOffset?: number
}

export type AttachmentDataSourcePort = {
  readonly list: (input: { readonly sessionID: string }) => Promise<readonly AttachmentResource[]>
  readonly status: (input: { readonly sessionID: string; readonly attachmentID: string }) => Promise<AttachmentResource | undefined>
  readonly search: (input: { readonly sessionID: string; readonly query: string; readonly limit: number }) => Promise<readonly AttachmentMatch[]>
  readonly read: (input: { readonly sessionID: string; readonly attachmentID: string; readonly offset: number; readonly length: number }) => Promise<AttachmentReadResult>
}

export type CsvColumn = {
  readonly name: string
  readonly type: "string" | "number" | "boolean" | "date"
  readonly nullable: boolean
}

export type CsvRow = {
  readonly rowNumber: number
  readonly values: Readonly<Record<string, string | null>>
}

export type CsvFilter = {
  readonly column: string
  readonly operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains"
  readonly value: string | number | boolean | null
}

export type CsvSource = {
  readonly sessionID: string
  readonly attachmentID: string
  readonly name: string
  readonly mime: string
  readonly sizeBytes: number
}

export type CsvInspectResult = {
  readonly source: CsvSource
  readonly columns: readonly CsvColumn[]
  readonly sample: readonly CsvRow[]
  readonly truncated: boolean
}

export type CsvRowsResult = {
  readonly source: CsvSource
  readonly rows: readonly CsvRow[]
  readonly truncated: boolean
  readonly nextCursor?: string
}

export type CsvAggregateResult = {
  readonly source: CsvSource
  readonly groups: readonly {
    readonly group: Readonly<Record<string, string | null>>
    readonly values: Readonly<Record<string, number | null>>
  }[]
}

export type CsvAggregateMeasure = {
  readonly function: "count" | "sum" | "avg" | "min" | "max"
  readonly column?: string
  readonly as?: string
}

export type CsvDataSourcePort = {
  readonly inspect: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly sampleRows?: number
    readonly maxBytes?: number
    readonly timeoutMs?: number
  }) => Promise<CsvInspectResult>
  readonly sample: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly limit?: number
    readonly maxBytes?: number
    readonly timeoutMs?: number
  }) => Promise<CsvRowsResult>
  readonly query: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly columns?: readonly string[]
    readonly filters?: readonly CsvFilter[]
    readonly limit?: number
    readonly maxBytes?: number
    readonly timeoutMs?: number
    readonly cursor?: string
  }) => Promise<CsvRowsResult>
  readonly aggregate: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly groupBy?: readonly string[]
    readonly measures: readonly CsvAggregateMeasure[]
    readonly maxGroups?: number
    readonly maxBytes?: number
    readonly timeoutMs?: number
  }) => Promise<CsvAggregateResult>
}

export type JsonDataSourcePort = {
  readonly inspect: (input: { readonly sessionID: string; readonly attachmentID: string; readonly maxBytes?: number }) => Promise<NexumJsonObject>
  readonly query: (input: { readonly sessionID: string; readonly attachmentID: string; readonly path: string; readonly limit?: number }) => Promise<NexumJsonObject>
}

export type DocumentDataSourcePort = {
  readonly inspect: (input: { readonly sessionID: string; readonly attachmentID: string }) => Promise<NexumJsonObject>
  readonly search: (input: { readonly sessionID: string; readonly attachmentID: string; readonly query: string; readonly limit: number }) => Promise<NexumJsonObject>
  readonly read: (input: { readonly sessionID: string; readonly attachmentID: string; readonly locator: string; readonly maxBytes: number }) => Promise<NexumJsonObject>
}

export type ToolPortResult = NexumToolResult

export type WorkspaceDataSourcePort = {
  readonly list: (input: { readonly sessionID: string; readonly path?: string; readonly limit: number }) => Promise<NexumJsonObject>
  readonly status: (input: { readonly sessionID: string; readonly path: string }) => Promise<NexumJsonObject>
  readonly read: (input: { readonly sessionID: string; readonly path: string; readonly offset: number; readonly length: number }) => Promise<NexumJsonObject>
  readonly search: (input: { readonly sessionID: string; readonly query: string; readonly path?: string; readonly limit: number }) => Promise<NexumJsonObject>
  readonly write: (input: { readonly sessionID: string; readonly path: string; readonly content: string }) => Promise<NexumJsonObject>
  readonly remove: (input: { readonly sessionID: string; readonly path: string }) => Promise<NexumJsonObject>
}

export type GitDataSourcePort = {
  readonly status: (input: { readonly sessionID: string; readonly path?: string }) => Promise<NexumJsonObject>
  readonly diff: (input: { readonly sessionID: string; readonly path?: string; readonly staged: boolean; readonly maxBytes: number }) => Promise<NexumJsonObject>
  readonly log: (input: { readonly sessionID: string; readonly path?: string; readonly limit: number }) => Promise<NexumJsonObject>
  readonly branches: (input: { readonly sessionID: string; readonly path?: string }) => Promise<NexumJsonObject>
  readonly commit: (input: { readonly sessionID: string; readonly path?: string; readonly message: string }) => Promise<NexumJsonObject>
  readonly checkout: (input: { readonly sessionID: string; readonly path?: string; readonly branch: string; readonly create: boolean }) => Promise<NexumJsonObject>
}

export type BrowserDataSourcePort = {
  readonly tabs: (input: { readonly sessionID: string }) => Promise<NexumJsonObject>
  readonly snapshot: (input: { readonly sessionID: string; readonly tabID?: string; readonly maxBytes: number }) => Promise<NexumJsonObject>
  readonly read: (input: { readonly sessionID: string; readonly tabID?: string; readonly locator: string; readonly maxBytes: number }) => Promise<NexumJsonObject>
}

export type WebDataSourcePort = {
  readonly search: (input: { readonly sessionID: string; readonly query: string; readonly limit: number }) => Promise<NexumJsonObject>
  readonly open: (input: { readonly sessionID: string; readonly url: string; readonly maxBytes: number }) => Promise<NexumJsonObject>
}

export type ShellDataSourcePort = {
  readonly execute: (input: { readonly sessionID: string; readonly command: string; readonly cwd?: string; readonly timeoutMs: number }) => Promise<NexumJsonObject>
}

export type OrchestrationDataSourcePort = {
  readonly submit: (input: { readonly sessionID: string; readonly plan: NexumJsonObject }) => Promise<NexumJsonObject>
  readonly status: (input: { readonly sessionID: string; readonly planID: string }) => Promise<NexumJsonObject>
}
