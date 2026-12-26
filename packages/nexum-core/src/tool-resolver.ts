import type { ModelToolDefinition, NexumToolBinding } from "./index.ts"

export type NexumToolResolverScalar = string | number | boolean | null

export type NexumToolAttachmentContext = {
  readonly attachmentID: string
  readonly name: string
  readonly extension?: string
  readonly mime?: string
  readonly sizeBytes?: number
  readonly status: "uploading" | "parsing" | "ready" | "failed" | "cancelled" | "expired"
  readonly parser?: {
    readonly kind?: string
    readonly capabilities?: readonly string[]
  }
  readonly metadata?: Readonly<Record<string, NexumToolResolverScalar>>
}

export type NexumToolResolveContext = {
  readonly sessionID: string
  readonly agentMode?: "plan" | "build"
  readonly attachments: readonly NexumToolAttachmentContext[]
  readonly capabilities?: readonly string[]
  readonly permissions?: readonly string[]
  readonly explicitToolIDs?: readonly string[]
  readonly metadata?: Readonly<Record<string, NexumToolResolverScalar>>
}

export type NexumToolResolver = {
  readonly resolverID: string
  readonly priority?: number
  readonly resolve: (context: NexumToolResolveContext) => Promise<readonly NexumToolBinding[]> | readonly NexumToolBinding[]
}

export type NexumToolResolverFailure = {
  readonly resolverID: string
  readonly errorCode: "resolver_failed" | "invalid_contribution"
}

export type NexumToolResolverResolution = {
  readonly definitions: readonly ModelToolDefinition[]
  readonly bindings: readonly NexumToolBinding[]
  readonly failures: readonly NexumToolResolverFailure[]
}

export type NexumToolResolverChain = {
  readonly register: (resolver: NexumToolResolver) => void
  readonly resolve: (context: NexumToolResolveContext) => Promise<NexumToolResolverResolution>
}

export class NexumToolResolverError extends Error {
  readonly code: "conflict" | "invalid"

  constructor(code: "conflict" | "invalid", message: string) {
    super(message)
    this.name = "NexumToolResolverError"
    this.code = code
  }
}

export function createNexumToolResolverChain(resolvers: readonly NexumToolResolver[] = []): NexumToolResolverChain {
  const registered: { readonly resolver: NexumToolResolver; readonly order: number }[] = []
  resolvers.forEach(register)

  return { register, resolve }

  function register(resolver: NexumToolResolver): void {
    if (!resolver || typeof resolver.resolverID !== "string" || !resolver.resolverID.trim() || typeof resolver.resolve !== "function") {
      throw new NexumToolResolverError("invalid", "resolver id and resolve function are required")
    }
    if (registered.some((item) => item.resolver.resolverID === resolver.resolverID)) {
      throw new NexumToolResolverError("conflict", `resolver already registered: ${resolver.resolverID}`)
    }
    registered.push({ resolver, order: registered.length })
  }

  async function resolve(context: NexumToolResolveContext): Promise<NexumToolResolverResolution> {
    const bindings = new Map<string, NexumToolBinding>()
    const failures: NexumToolResolverFailure[] = []
    const ordered = [...registered].sort((left, right) => (right.resolver.priority ?? 0) - (left.resolver.priority ?? 0) || left.order - right.order)

    for (const item of ordered) {
      const result = await Promise.resolve(item.resolver.resolve(context)).then(
        (value) => ({ ok: true as const, value }),
        () => ({ ok: false as const }),
      )
      if (!result.ok) {
        failures.push({ resolverID: item.resolver.resolverID, errorCode: "resolver_failed" })
        continue
      }
      if (!Array.isArray(result.value)) {
        failures.push({ resolverID: item.resolver.resolverID, errorCode: "invalid_contribution" })
        continue
      }
      for (const binding of result.value) {
        if (!isValidBinding(binding)) {
          failures.push({ resolverID: item.resolver.resolverID, errorCode: "invalid_contribution" })
          continue
        }
        if (!bindings.has(binding.definition.name)) bindings.set(binding.definition.name, binding)
      }
    }

    const resolvedBindings = [...bindings.values()]
    return {
      bindings: resolvedBindings,
      definitions: resolvedBindings.map((binding) => binding.definition),
      failures,
    }
  }
}

function isValidBinding(value: unknown): value is NexumToolBinding {
  if (!value || typeof value !== "object") return false
  const binding = value as { readonly definition?: { readonly name?: unknown }; readonly execute?: unknown }
  return typeof binding.definition?.name === "string" && Boolean(binding.definition.name.trim()) && typeof binding.execute === "function"
}
