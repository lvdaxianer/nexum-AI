export type NexumBrowserSourceLocation = {
  readonly path: string
  readonly line?: number
  readonly column?: number
}

export type NexumBrowserAnnotationInput = {
  readonly browserSessionID: string
  readonly pageID: string
  readonly elementRef: string
  readonly html?: string
  readonly computedStyle?: Readonly<Record<string, string>>
  readonly screenshotRef?: string
  readonly source?: NexumBrowserSourceLocation
  readonly note?: string
  readonly createdAt?: string
}

export type NexumBrowserAnnotation = NexumBrowserAnnotationInput & {
  readonly id: string
  readonly kind: "browser_annotation"
  readonly html?: string
  readonly computedStyle?: Readonly<Record<string, string>>
  readonly note?: string
}

export function createNexumBrowserAnnotation(input: NexumBrowserAnnotationInput): NexumBrowserAnnotation {
  return {
    ...input,
    id: `browser-annotation-${crypto.randomUUID()}`,
    kind: "browser_annotation",
    ...(input.html ? { html: boundText(redactMarkup(input.html), 32_768) } : {}),
    ...(input.computedStyle ? { computedStyle: redactRecord(input.computedStyle) } : {}),
    ...(input.note ? { note: boundText(redactText(input.note), 4_096) } : {}),
    createdAt: input.createdAt ?? new Date().toISOString(),
  }
}

export function toNexumBrowserAnnotationAttachment(annotation: NexumBrowserAnnotation): Record<string, unknown> {
  return {
    type: annotation.kind,
    id: annotation.id,
    browserSessionID: annotation.browserSessionID,
    pageID: annotation.pageID,
    elementRef: annotation.elementRef,
    ...(annotation.html ? { html: annotation.html } : {}),
    ...(annotation.computedStyle ? { computedStyle: annotation.computedStyle } : {}),
    ...(annotation.screenshotRef ? { screenshotRef: annotation.screenshotRef } : {}),
    ...(annotation.source ? { source: annotation.source } : {}),
    ...(annotation.note ? { note: annotation.note } : {}),
  }
}

function redactMarkup(value: string): string {
  return value.replace(/\b(value|token|password|secret|authorization|cookie)\s*=\s*(["'])[^"']*\2/gi, '$1="[REDACTED]"')
}

function redactText(value: string): string {
  return value.replace(/\b(token|password|secret|authorization|cookie)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
}

function redactRecord(record: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, /token|password|secret|authorization|cookie/i.test(key) ? "[REDACTED]" : boundText(redactText(value), 2_048)]))
}

function boundText(value: string, maxBytes: number): string {
  return Buffer.byteLength(value, "utf8") <= maxBytes ? value : `${Buffer.from(value).subarray(0, maxBytes).toString("utf8")}…`
}
