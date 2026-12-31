/** Skill 驱动的 Session Tool binding、懒加载和 catalog 解析。 */

import { createNexumToolResolverChain, toNexumErrorInfo } from "@nexum/core"
import type {
  EventSink,
  ModelToolDefinition,
  NexumToolCatalog,
  NexumSkillActivationTools,
  NexumSkillRegistry,
  NexumSkillSummary,
  NexumSkillToolProvider,
  NexumSessionToolBinding,
  NexumSessionToolBindingStore,
  NexumSessionSkillBindingStore,
  NexumToolBinding,
  NexumToolResolveContext,
  NexumToolResolver,
  ToolPort,
  ToolRequest,
  ToolResult,
} from "@nexum/core"
import { createNexumToolRegistry, type NexumToolGroupRegistration, type NexumToolRegistration } from "@nexum/function-calling"
import type { NexumAttachmentResourceRef, NexumJsonObject, NexumToolResult } from "@nexum/protocol"

const DIX_FORBIDDEN_HOST_TOOL_NAMES = new Set(["shell", "read", "write", "delete", "list", "search", "edit"])
const ORCHESTRATION_TOOL_NAMES = new Set(["subagent", "subagent_fork", "subagent_collect"])

export interface NexumSessionToolRuntimeOptions {
  readonly registry: NexumSkillRegistry
  readonly store: NexumSessionToolBindingStore
  readonly sessionSkills?: NexumSessionSkillBindingStore
  readonly providers?: readonly NexumSkillToolProvider[]
  readonly globalTool: ToolPort
  readonly events?: EventSink
  readonly toolResolvers?: readonly NexumToolResolver[]
}

export type NexumToolGroupVisibilityResolver = (input: {
  readonly sessionID: string
  readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
}) => readonly string[] | Promise<readonly string[]>

export interface NexumSessionToolCatalog {
  readonly definitions: readonly ModelToolDefinition[]
  readonly bindings: readonly NexumToolBinding[]
  readonly version: string
  readonly mode: NexumToolCatalog["mode"]
  readonly toolIDs: readonly string[]
  readonly workflowId?: string
  readonly traceId?: string
}

export interface NexumSessionToolRuntime {
  readonly resolveCatalog: (input: {
    readonly sessionID: string
    readonly globalDefinitions: readonly ModelToolDefinition[]
    readonly activations?: readonly NexumSkillActivationTools[]
    readonly catalog?: NexumToolCatalog
    readonly requestId?: string
    readonly traceId?: string
    readonly workflowId?: string
    readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
    readonly toolContext?: Omit<NexumToolResolveContext, "sessionID">
  }) => Promise<NexumSessionToolCatalog>
  readonly port: ToolPort
  readonly fork: (sourceSessionID: string, targetSessionID: string) => Promise<void>
  readonly registerTool: (sessionID: string, registration: NexumToolRegistration) => void
  readonly registerToolGroup: (sessionID: string, registration: NexumToolGroupRegistration) => void
  readonly registerToolResolver: (resolver: NexumToolResolver) => void
  readonly setToolGroupVisibilityResolver: (resolver?: NexumToolGroupVisibilityResolver) => void
}

export function createNexumSessionToolRuntime(options: NexumSessionToolRuntimeOptions): NexumSessionToolRuntime {
  const sessionBindings = new Map<string, NexumToolBinding>()
  const sessionCatalogs = new Map<string, { readonly sessionNames: ReadonlySet<string>; readonly allowedNames: ReadonlySet<string> }>()
  const sessionContexts = new Map<string, { readonly requestId?: string; readonly traceId?: string; readonly workflowId?: string }>()
  const sequences = new Map<string, number>()
  const functionCallingRegistries = new Map<string, ReturnType<typeof createNexumToolRegistry>>()
  const resolverChain = createNexumToolResolverChain(options.toolResolvers)
  let toolGroupVisibilityResolver: NexumToolGroupVisibilityResolver | undefined

  return {
    resolveCatalog,
    port: { execute },
    fork,
    registerTool,
    registerToolGroup,
    registerToolResolver: resolverChain.register,
    setToolGroupVisibilityResolver,
  }

  function registerTool(sessionID: string, registration: NexumToolRegistration): void {
    getFunctionCallingRegistry(sessionID).registerTool(registration)
  }

  function registerToolGroup(sessionID: string, registration: NexumToolGroupRegistration): void {
    getFunctionCallingRegistry(sessionID).registerGroup(registration)
  }

  /**
   * 设置宿主提供的 Session 级 Tool Group 可见性解析器。
   *
   * @param resolver - 返回当前 Session 可见 Group ID 的解析器
   * @author lvdaxianer@yeah.net
   */
  function setToolGroupVisibilityResolver(resolver?: NexumToolGroupVisibilityResolver): void {
    toolGroupVisibilityResolver = resolver
  }

  async function fork(sourceSessionID: string, targetSessionID: string): Promise<void> {
    const bindings = await options.store.list(sourceSessionID)
    await options.store.replace(targetSessionID, bindings.map((binding) => ({
      ...binding,
      sessionID: targetSessionID,
      updatedAt: new Date().toISOString(),
    })))
  }

  async function resolveCatalog(input: {
    readonly sessionID: string
    readonly globalDefinitions: readonly ModelToolDefinition[]
    readonly activations?: readonly NexumSkillActivationTools[]
    readonly catalog?: NexumToolCatalog
    readonly requestId?: string
    readonly traceId?: string
    readonly workflowId?: string
    readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
    readonly toolContext?: Omit<NexumToolResolveContext, "sessionID">
  }): Promise<NexumSessionToolCatalog> {
    const explicitCatalog = input.catalog && input.catalog.mode !== "default" ? input.catalog : undefined
    const functionCallingRegistry = functionCallingRegistries.get(input.sessionID)
    const injectedDefinitions = functionCallingRegistry?.definitions() ?? []
    const hostGlobalNames = new Set(input.globalDefinitions.map((definition) => definition.name))
    const visibleGroupIDs = toolGroupVisibilityResolver
      ? new Set(await toolGroupVisibilityResolver({ sessionID: input.sessionID, attachmentResources: input.attachmentResources }))
      : undefined
    const visibleInjectedDefinitions = (explicitCatalog
      ? injectedDefinitions.filter((definition) => explicitCatalog.definitions.some((item) => item.name === definition.id))
      : injectedDefinitions
    ).filter((definition) => !hostGlobalNames.has(definition.id) && (visibleGroupIDs === undefined || visibleGroupIDs.has(definition.groupID)))
    const allGlobalDefinitions = [
      ...input.globalDefinitions,
      ...visibleInjectedDefinitions.map((definition) => ({ name: definition.id, description: definition.description, parameters: { ...definition.inputSchema } })),
    ]
    const explicitToolNames = new Set(explicitCatalog?.definitions.map((definition) => definition.name) ?? [])
    const orchestrationDefinitions = allGlobalDefinitions.filter((definition) => ORCHESTRATION_TOOL_NAMES.has(definition.name) && !explicitToolNames.has(definition.name))
    const globalDefinitions = explicitCatalog?.mode === "dix-only"
      ? [...explicitCatalog.definitions.filter((definition) => !DIX_FORBIDDEN_HOST_TOOL_NAMES.has(definition.name)), ...orchestrationDefinitions]
      : explicitCatalog
        ? [...explicitCatalog.definitions, ...orchestrationDefinitions]
        : allGlobalDefinitions
    const context = {
      ...(input.requestId ? { requestId: input.requestId } : {}),
      ...(input.traceId ?? explicitCatalog?.traceId ? { traceId: input.traceId ?? explicitCatalog?.traceId } : {}),
      ...(input.workflowId ?? explicitCatalog?.workflowId ? { workflowId: input.workflowId ?? explicitCatalog?.workflowId } : {}),
    }
    if (Object.keys(context).length > 0) sessionContexts.set(input.sessionID, context)
    else sessionContexts.delete(input.sessionID)
    const activationBySkill = new Map((input.activations ?? []).map((activation) => [activation.skillID, activation]))
    const allStored = await options.store.list(input.sessionID)
    const enabledSessionSkillIDs = options.sessionSkills
      ? new Set((await options.sessionSkills.list(input.sessionID)).filter((binding) => binding.status === "enabled").map((binding) => binding.skillID))
      : undefined
    const stored = enabledSessionSkillIDs
      ? allStored.filter((binding) => enabledSessionSkillIDs.has(binding.skillID) || activationBySkill.has(binding.skillID))
      : allStored
    const summaries = await visibleSummaries(input.sessionID)
    const skillIDs = [...new Set([...stored.map((binding) => binding.skillID), ...activationBySkill.keys()])]
    const previousRevision = Math.max(0, ...stored.map((binding) => binding.revision))
    const nextBindings: NexumSessionToolBinding[] = []
    const loaded = new Map<string, NexumToolBinding>()
    let revision = previousRevision

    for (const skillID of skillIDs) {
      const explicit = activationBySkill.get(skillID)
      const summary = summaries.find((item) => item.id === skillID)
      if (!explicit && !summary) {
        const unavailable = stored.filter((binding) => binding.skillID === skillID).map((binding) => ({ ...binding, status: "unavailable" as const }))
        nextBindings.push(...unavailable)
        await publish(input.sessionID, "skill.tools.unavailable", { skillID, reason: "skill_not_found" })
        continue
      }
      const declarations = explicit?.declarations ?? summary?.toolDeclarations ?? []
      const digest = explicit?.skillDigest ?? summary?.digest ?? stored.find((binding) => binding.skillID === skillID)?.skillDigest ?? ""
      const storedForSkill = stored.filter((binding) => binding.skillID === skillID)
      const providers = mergeDeclarations(declarations)
      if (providers.length === 0) {
        if (storedForSkill.length > 0) {
          revision += 1
          await publish(input.sessionID, "skill.tools.reconciled", {
            skillID,
            revision,
            added: [],
            removed: storedForSkill.flatMap((binding) => binding.names),
          })
        }
        continue
      }
      for (const declaration of providers) {
        const previous = storedForSkill.find((binding) => binding.providerID === declaration.providerID)
        const changed = !previous || previous.skillDigest !== digest || !sameNames(previous.names, declaration.names)
        if (changed) revision += 1
        const provider = options.providers?.find((item) => item.providerID === declaration.providerID)
        if (!provider) {
          nextBindings.push(createMetadata(input.sessionID, skillID, declaration, digest, changed ? revision : previous.revision, "unavailable"))
          await publish(input.sessionID, "skill.tools.failed", { skillID, providerID: declaration.providerID, errorCode: "provider_not_registered" })
          continue
        }
        const result = await provider.load({ sessionID: input.sessionID, skillID, names: declaration.names }).then(
          (bindings) => ({ ok: true as const, bindings }),
          () => ({ ok: false as const }),
        )
        if (!result.ok) {
          nextBindings.push(createMetadata(input.sessionID, skillID, declaration, digest, changed ? revision : previous?.revision ?? revision, "unavailable"))
          await publish(input.sessionID, "skill.tools.failed", { skillID, providerID: declaration.providerID, errorCode: "provider_load_failed" })
          continue
        }
        const valid = validateProviderBindings(result.bindings, declaration.names)
        if (!valid) {
          nextBindings.push(createMetadata(input.sessionID, skillID, declaration, digest, changed ? revision : previous?.revision ?? revision, "unavailable"))
          await publish(input.sessionID, "skill.tools.failed", { skillID, providerID: declaration.providerID, errorCode: "provider_binding_invalid" })
          continue
        }
        result.bindings.forEach((binding) => loaded.set(binding.definition.name, binding))
        nextBindings.push(createMetadata(input.sessionID, skillID, declaration, digest, changed ? revision : previous?.revision ?? revision, "active"))
        if (changed) {
          await publish(input.sessionID, "skill.tools.reconciled", {
            skillID,
            providerID: declaration.providerID,
            revision: changed ? revision : previous.revision,
            added: declaration.names.filter((name) => !previous?.names.includes(name)),
            removed: previous?.names.filter((name) => !declaration.names.includes(name)) ?? [],
          })
        }
      }
    }
    if (functionCallingRegistry) {
      visibleInjectedDefinitions.forEach((definition) => loaded.set(definition.id, createFunctionCallingBinding(functionCallingRegistry, definition)))
    }
    const resolved = await resolverChain.resolve(createToolResolveContext(input, explicitCatalog))
    const resolverExplicitToolNames = new Set(explicitCatalog?.definitions.map((definition) => definition.name) ?? [])
    resolved.bindings
      .filter((binding) => explicitCatalog?.mode === "dix-only" ? false : explicitCatalog ? resolverExplicitToolNames.has(binding.definition.name) : true)
      .forEach((binding) => {
        if (!hostGlobalNames.has(binding.definition.name) && !loaded.has(binding.definition.name)) loaded.set(binding.definition.name, binding)
      })
    await options.store.replace(input.sessionID, nextBindings)
    for (const key of [...sessionBindings.keys()]) {
      if (key.startsWith(`${input.sessionID}:`)) sessionBindings.delete(key)
    }
    loaded.forEach((binding, name) => sessionBindings.set(`${input.sessionID}:${name}`, binding))
    const sessionDefinitions = explicitCatalog?.mode === "dix-only"
      ? []
      : [...loaded.values()].map((binding) => binding.definition)
    const sessionNames = new Set(sessionDefinitions.map((definition) => definition.name))
    const definitions = uniqueDefinitions(globalDefinitions.filter((definition) => !sessionNames.has(definition.name)), sessionDefinitions)
    sessionCatalogs.set(input.sessionID, {
      sessionNames,
      allowedNames: new Set(definitions.map((definition) => definition.name)),
    })
    await publish(input.sessionID, "skill.tools.catalog.resolved", {
      version: explicitCatalog?.version ?? "default",
      toolIDs: definitions.map((definition) => definition.name),
      ...(explicitCatalog?.workflowId || input.workflowId ? { workflowId: explicitCatalog?.workflowId ?? input.workflowId } : {}),
      ...(explicitCatalog?.traceId || input.traceId ? { traceId: explicitCatalog?.traceId ?? input.traceId } : {}),
    }, input.requestId, { traceId: context.traceId, workflowId: context.workflowId })
    return {
      definitions,
      bindings: [...loaded.values()],
      version: explicitCatalog?.version ?? "default",
      mode: explicitCatalog?.mode ?? "default",
      toolIDs: definitions.map((definition) => definition.name),
      ...(explicitCatalog?.workflowId || input.workflowId ? { workflowId: explicitCatalog?.workflowId ?? input.workflowId } : {}),
      ...(explicitCatalog?.traceId || input.traceId ? { traceId: explicitCatalog?.traceId ?? input.traceId } : {}),
    }
  }

  async function execute(request: ToolRequest): Promise<ToolResult> {
    const catalog = sessionCatalogs.get(request.sessionID)
    if (!catalog?.allowedNames.has(request.toolName)) return { ok: false, output: "Tool 不在当前 workflow catalog 中", errorCode: "tool_failed", status: "failed" }
    if (!catalog.sessionNames.has(request.toolName)) return options.globalTool.execute(request)
    const binding = sessionBindings.get(`${request.sessionID}:${request.toolName}`)
    if (!binding) return { ok: false, output: "Session Tool 不可用", errorCode: "tool_failed", status: "failed" }
    await publish(request.sessionID, "skill.tools.requested", { toolName: request.toolName })
    const result = await binding.execute(request).then(
      (value) => value,
      (error) => ({
        ok: false,
        output: "Session Tool 执行失败",
        errorCode: "tool_failed" as const,
        status: "failed" as const,
        error: toNexumErrorInfo(error, { code: "NEXUM_TOOL_ERROR", phase: "execute" }),
      }),
    )
    await publish(request.sessionID, result.ok ? "skill.tools.completed" : "skill.tools.failed", {
      toolName: request.toolName,
      ok: result.ok,
      ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    })
    return result
  }

  async function visibleSummaries(sessionID: string): Promise<readonly NexumSkillSummary[]> {
    const global = await options.registry.list()
    const session = await options.registry.listFor?.({ namespace: "session", sessionID }) ?? []
    const summaries = new Map(global.map((summary) => [summary.id, summary]))
    session.forEach((summary) => summaries.set(summary.id, summary))
    return [...summaries.values()]
  }

  function getFunctionCallingRegistry(sessionID: string) {
    const existing = functionCallingRegistries.get(sessionID)
    if (existing) return existing
    const registry = createNexumToolRegistry({ sessionID })
    functionCallingRegistries.set(sessionID, registry)
    return registry
  }

  async function publish(
    sessionID: string,
    type: string,
    data: Record<string, unknown>,
    requestId?: string,
    context?: { readonly requestId?: string; readonly traceId?: string; readonly workflowId?: string },
  ): Promise<void> {
    if (!options.events) return
    const eventContext = context ?? sessionContexts.get(sessionID)
    const sequence = options.events.nextSequence
      ? await options.events.nextSequence(sessionID)
      : (sequences.set(sessionID, (sequences.get(sessionID) ?? 0) + 1), sequences.get(sessionID)!)
    await options.events.publish({
      eventID: crypto.randomUUID(),
      sessionID,
      type,
      sequence,
      occurredAt: new Date().toISOString(),
      ...(requestId ? { requestId } : eventContext?.requestId ? { requestId: eventContext.requestId } : {}),
      ...(eventContext?.traceId ? { traceId: eventContext.traceId } : {}),
      ...(eventContext?.workflowId ? { workflowId: eventContext.workflowId } : {}),
      data,
    })
  }
}

function createToolResolveContext(
  input: {
    readonly sessionID: string
    readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
    readonly toolContext?: Omit<NexumToolResolveContext, "sessionID">
  },
  explicitCatalog: NexumToolCatalog | undefined,
): NexumToolResolveContext {
  const attachments = input.toolContext?.attachments ?? (input.attachmentResources ?? []).map((resource) => ({
    attachmentID: resource.attachmentID,
    name: resource.name,
    extension: attachmentExtension(resource.name),
    mime: resource.mime,
    sizeBytes: resource.sizeBytes,
    status: resource.status,
    metadata: {
      receivedBytes: resource.receivedBytes ?? null,
      entryCount: resource.entryCount ?? null,
      errorCode: resource.errorCode ?? null,
    },
  }))
  return {
    ...input.toolContext,
    sessionID: input.sessionID,
    attachments,
    ...(input.toolContext?.explicitToolIDs
      ? { explicitToolIDs: input.toolContext.explicitToolIDs }
      : explicitCatalog
        ? { explicitToolIDs: explicitCatalog.definitions.map((definition) => definition.name) }
        : {}),
  }
}

function attachmentExtension(name: string): string | undefined {
  const normalized = name.toLowerCase()
  if (normalized.endsWith(".tar.gz")) return ".tar.gz"
  const index = normalized.lastIndexOf(".")
  return index > 0 ? normalized.slice(index) : undefined
}

function createFunctionCallingBinding(
  registry: ReturnType<typeof createNexumToolRegistry>,
  definition: ReturnType<typeof registry.definitions>[number],
): NexumToolBinding {
  return {
    definition: {
      name: definition.id,
      description: definition.description,
      parameters: { ...definition.inputSchema },
    },
    execute: async (request) => {
      const input = toNexumJsonObject(request.input)
      if (!input) return { ok: false, output: "Function Calling Tool 输入不是 JSON Object", errorCode: "invalid_input", status: "failed" }
      const result = await registry.execute({
        invocationID: crypto.randomUUID(),
        toolID: definition.id,
        sessionID: request.sessionID,
        input,
      })
      return toModelToolResult(result)
    },
  }
}

function toModelToolResult(result: NexumToolResult): ToolResult {
  if (result.status === "succeeded") {
    return { ok: true, output: JSON.stringify({ ...result.output, ...(result.citations ? { citations: result.citations } : {}) }) }
  }
  return { ok: false, output: JSON.stringify({ error: result.error, ...(result.citations ? { citations: result.citations } : {}) }), errorCode: result.error.code === "tool_invalid_input" ? "invalid_input" : "tool_failed", status: "failed" }
}

function toNexumJsonObject(input: Record<string, unknown>): NexumJsonObject | undefined {
  if (Object.entries(input).some(([, value]) => !isNexumJsonValue(value))) return undefined
  return input as NexumJsonObject
}

function isNexumJsonValue(value: unknown): value is NexumJsonObject[keyof NexumJsonObject] {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return true
  if (Array.isArray(value)) return value.every(isNexumJsonValue)
  if (typeof value !== "object") return false
  return Object.values(value).every(isNexumJsonValue)
}

function mergeDeclarations(declarations: readonly { readonly providerID: string; readonly names: readonly string[] }[]): readonly { readonly providerID: string; readonly names: readonly string[] }[] {
  const merged = new Map<string, string[]>()
  declarations.forEach((declaration) => merged.set(declaration.providerID, [...new Set([...(merged.get(declaration.providerID) ?? []), ...declaration.names])]))
  return [...merged.entries()].map(([providerID, names]) => ({ providerID, names }))
}

function createMetadata(
  sessionID: string,
  skillID: string,
  declaration: { readonly providerID: string; readonly names: readonly string[] },
  skillDigest: string,
  revision: number,
  status: NexumSessionToolBinding["status"],
): NexumSessionToolBinding {
  return { sessionID, skillID, providerID: declaration.providerID, names: [...declaration.names], skillDigest, revision, status, updatedAt: new Date().toISOString() }
}

function sameNames(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((name, index) => name === right[index])
}

function validateProviderBindings(bindings: readonly NexumToolBinding[], names: readonly string[]): boolean {
  const expected = new Set(names)
  return bindings.length === names.length && bindings.every((binding) => expected.has(binding.definition.name)) && new Set(bindings.map((binding) => binding.definition.name)).size === bindings.length
}

/**
 * 按首次出现顺序去除 Session Tool Catalog 中的重复定义。
 *
 * @param groups 待合并的工具定义组
 * @returns 唯一工具定义
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function uniqueDefinitions(...groups: readonly (readonly ModelToolDefinition[])[]): readonly ModelToolDefinition[] {
  const names = new Set<string>()
  return groups.flatMap((group) => group.filter((definition) => {
    if (names.has(definition.name)) return false
    names.add(definition.name)
    return true
  }))
}
