import type { BrowserDiagnostic, BrowserDiagnosticKind } from "@nexum/protocol"

export interface NexumBrowserDiagnosticsCollector {
  readonly add: (diagnostic: BrowserDiagnostic) => void
  readonly list: (kind?: BrowserDiagnosticKind) => readonly BrowserDiagnostic[]
  readonly clear: () => void
}

export function createNexumBrowserDiagnosticsCollector(options: { readonly maxPerKind?: number } = {}): NexumBrowserDiagnosticsCollector {
  const maxPerKind = Math.max(1, Math.floor(options.maxPerKind ?? 200))
  const diagnostics = new Map<BrowserDiagnosticKind, BrowserDiagnostic[]>()
  return {
    add: (diagnostic) => {
      const next = [...(diagnostics.get(diagnostic.kind) ?? []), diagnostic]
      diagnostics.set(diagnostic.kind, next.slice(-maxPerKind))
    },
    list: (kind) => kind ? [...(diagnostics.get(kind) ?? [])] : [...diagnostics.values()].flat(),
    clear: () => diagnostics.clear(),
  }
}
