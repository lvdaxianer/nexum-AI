import { randomUUID } from "node:crypto"
import {
  NEXUM_DEFAULT_LOCALE,
  loadNexumDefaultRolePrompt,
  NexumPermissionPolicyError,
  NexumRolePromptError,
  normalizeMcpServerConfig,
  redactNexumSensitiveText,
  requireNexumLocale,
  type McpCredentialStore,
  type McpCredentialStatus,
  type McpOAuthCredential,
  normalizeMcpServerScope,
  type McpServerConfig,
  type McpServerConfigStore,
  type McpServerScope,
  type MemoryItem,
  type MemoryPort,
  type MemoryQuery,
  type NexumLocale,
  type NexumLocaleStore,
  type NexumModelConfigInput,
  type NexumModelConfigStore,
  type NexumPermissionPolicyFilter,
  type NexumPermissionPolicyRule,
  type NexumPermissionPolicyRuleInput,
  type NexumPermissionPolicyRuleUpdate,
  type NexumPermissionPolicyStore,
  type NexumRolePrompt,
  type NexumRolePromptStore,
  type NexumSkillRegistration,
  type NexumSkillRegistrationStore,
  type NexumSkillMetadata,
  type NexumSkillMetadataStore,
} from "@nexum/core"
import {
  createEmptyState,
  readNexumModelConfigState,
  resolveNexumModelCredential,
  serializeNexumStoredModelConfigState,
  setNexumModelConfigDefault,
  toLegacyConfig,
  toSafeDefinition,
  updateNexumModelConfig,
  upsertNexumModelDefinition,
} from "@nexum/persistence/internal/model-config"
import type { NexumModelConfigState } from "@nexum/persistence/internal/model-config"
import type { NexumModelDefinitionInput } from "@nexum/persistence/internal/model-config"
import type { PostgresDatabase } from "./database.ts"

interface RecordRow { readonly record_key: string; readonly payload: unknown }

export function createPostgresModelConfigStore(database: PostgresDatabase): NexumModelConfigStore {
  const load = async (): Promise<NexumModelConfigState> => {
    const row = await readRecord(database, "model-config", "state")
    return row ? readNexumModelConfigState(row) : createEmptyState()
  }
  const save = (state: NexumModelConfigState) => writeRecord(database, "model-config", "state", serializeNexumStoredModelConfigState(state))
  return {
    async get() { const state = await load(); const model = state.defaultModelID === undefined ? state.models[0] : state.models.find((item) => item.id === state.defaultModelID); return model ? toLegacyConfig(model) : undefined },
    async getDefaultDefinition() { const state = await load(); const model = state.defaultModelID === undefined ? state.models[0] : state.models.find((item) => item.id === state.defaultModelID); return model ? toSafeDefinition(model) : undefined },
    async update(input: NexumModelConfigInput) { const result = updateNexumModelConfig(await load(), input); await save(result.state); return result.config },
    async list() { return (await load()).models.map(toSafeDefinition) },
    async getById(id) { const model = (await load()).models.find((item) => item.id === id.trim()); return model ? toSafeDefinition(model) : undefined },
    async upsert(input: NexumModelDefinitionInput) { const result = upsertNexumModelDefinition(await load(), input); await save(result.state); return result.definition },
    async setDefault(id) { const result = setNexumModelConfigDefault(await load(), id); await save(result.state); return result.definition },
    resolveCredential: async (id) => resolveNexumModelCredential(await load(), id),
  }
}

export function createPostgresRolePromptStore(database: PostgresDatabase): NexumRolePromptStore {
  return {
    async get() {
      const value = await readRecord(database, "role-prompt", "default") as NexumRolePrompt | undefined
      if (value?.source === "custom") return value
      return { prompt: await loadNexumDefaultRolePrompt(), source: "default" }
    },
    async update(prompt) { if (!prompt.trim() || prompt.length > 32_000) throw new NexumRolePromptError("invalid_prompt", "默认角色提示词无效"); const next: NexumRolePrompt = { prompt, source: "custom", updatedAt: new Date().toISOString() }; await writeRecord(database, "role-prompt", "default", next); return next },
    async reset() { const next: NexumRolePrompt = { prompt: await loadNexumDefaultRolePrompt(), source: "default" }; await writeRecord(database, "role-prompt", "default", next); return next },
  }
}

export function createPostgresLocaleStore(database: PostgresDatabase, initialLocale: NexumLocale = NEXUM_DEFAULT_LOCALE): NexumLocaleStore {
  const initial = requireNexumLocale(initialLocale)
  return { get: async () => requireNexumLocale((await readRecord(database, "locale", "current") as string | undefined) ?? initial), set: async (locale) => { const next = requireNexumLocale(locale); await writeRecord(database, "locale", "current", next); return next } }
}

export function createPostgresMemory(database: PostgresDatabase): MemoryPort {
  return {
    async upsert(input) { const key = `${input.namespace}:${input.id}`; const previous = await readRecord<MemoryItem>(database, "memory", key); const now = new Date().toISOString(); const item: MemoryItem = { ...input, createdAt: input.createdAt ?? previous?.createdAt ?? now, updatedAt: now }; await writeRecord(database, "memory", key, item); return item },
    async search(query: MemoryQuery = {}) { const items = await listRecords<MemoryItem>(database, "memory"); const text = query.text?.trim().toLocaleLowerCase(); const result = items.filter((item) => query.namespace === undefined || item.namespace === query.namespace).filter((item) => text === undefined || item.content.toLocaleLowerCase().includes(text)).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id)); return result.slice(0, query.limit === undefined ? result.length : Math.max(0, Math.floor(query.limit))) },
    async remove(id, namespace) { if (namespace !== undefined) { await deleteRecord(database, "memory", `${namespace}:${id}`); return }; const items = await listRecordKeys(database, "memory"); await Promise.all(items.filter((key) => key.endsWith(`:${id}`)).map((key) => deleteRecord(database, "memory", key))) },
  }
}

export function createPostgresSkillRegistrationStore(database: PostgresDatabase): NexumSkillRegistrationStore {
  return { list: async () => (await listRecords<NexumSkillRegistration>(database, "skill-registration")).sort((left, right) => left.address.localeCompare(right.address)), save: (registration) => writeRecord(database, "skill-registration", registration.address, registration), remove: (address) => deleteRecord(database, "skill-registration", address) }
}

export function createPostgresSkillMetadataStore(database: PostgresDatabase): NexumSkillMetadataStore {
  return {
    list: async (query) => (await listRecords<NexumSkillMetadata>(database, "skill-metadata"))
      .filter((metadata) => query?.namespace === undefined || metadata.namespace === query.namespace)
      .filter((metadata) => query?.sessionID === undefined || metadata.sessionID === query.sessionID),
    get: (owner, skillID) => readRecord(database, "skill-metadata", metadataKey(owner, skillID)),
    upsert: (metadata) => writeRecord(database, "skill-metadata", metadataKey(metadata, metadata.id), metadata),
    remove: (owner, skillID) => deleteRecord(database, "skill-metadata", metadataKey(owner, skillID)),
    async deleteSession(sessionID) {
      const metadata = await listRecords<NexumSkillMetadata>(database, "skill-metadata")
      await Promise.all(metadata.filter((item) => item.sessionID === sessionID).map((item) => deleteRecord(database, "skill-metadata", metadataKey(item, item.id))))
    },
  }
}

export function createPostgresMcpServerConfigStore(database: PostgresDatabase): McpServerConfigStore {
  return { list: async () => (await listRecords<McpServerConfig>(database, "mcp-config")).sort((left, right) => left.id.localeCompare(right.id)), get: (serverID) => readRecord(database, "mcp-config", serverID), save: async (config) => { const next = normalizeMcpServerConfig(config); await writeRecord(database, "mcp-config", next.id, next) }, remove: (serverID) => deleteRecord(database, "mcp-config", serverID) }
}

export function createPostgresMcpCredentialStore(database: PostgresDatabase): McpCredentialStore {
  return {
    async get(serverID, serverScope) {
      const key = mcpCredentialKey(serverID, serverScope)
      return (await readRecord<McpOAuthCredential>(database, "mcp-credential", key)) ??
        (serverScope?.kind === "global" || serverScope === undefined
          ? readRecord<McpOAuthCredential>(database, "mcp-credential", serverID)
          : undefined)
    },
    save: (credential) => writeRecord(database, "mcp-credential", mcpCredentialKey(credential.serverID, credential.serverScope), credential),
    async remove(serverID, serverScope) {
      await deleteRecord(database, "mcp-credential", mcpCredentialKey(serverID, serverScope))
      if (serverScope?.kind === "global" || serverScope === undefined) await deleteRecord(database, "mcp-credential", serverID)
    },
    async status(serverID, serverScope) {
      const credential = await this.get(serverID, serverScope)
      return postgresCredentialStatus(credential)
    },
  }
}

function mcpCredentialKey(serverID: string, serverScope?: McpServerScope): string {
  const scope = normalizeMcpServerScope(serverScope)
  return JSON.stringify([scope.kind, scope.kind === "session" ? scope.sessionID : "", serverID])
}

function postgresCredentialStatus(credential: McpOAuthCredential | undefined): McpCredentialStatus {
  if (!credential?.accessToken) return { status: credential?.clientId ? "needs_authorization" : "missing", kind: "oauth", needsAuthorization: Boolean(credential?.clientId) }
  if (credential.expiresAt !== undefined && credential.expiresAt <= Date.now()) return { status: "expired", kind: "oauth", expiresAt: credential.expiresAt }
  return { status: "configured", kind: "oauth", ...(credential.expiresAt !== undefined ? { expiresAt: credential.expiresAt } : {}) }
}

export function createPostgresPermissionPolicyStore(database: PostgresDatabase): NexumPermissionPolicyStore {
  const listAll = () => listRecords<NexumPermissionPolicyRule>(database, "permission-policy")
  return {
    async list(filter?: NexumPermissionPolicyFilter) { const rules = await listAll(); return rules.filter((rule) => !filter?.sessionID || rule.scope === "global" || rule.sessionID === filter.sessionID).sort((left, right) => left.scope.localeCompare(right.scope) || left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)) },
    get: (ruleID) => readRecord(database, "permission-policy", ruleID),
    async add(input: NexumPermissionPolicyRuleInput) { const action = normalizeAction(input.action); const resource = redactNexumSensitiveText(input.resource.trim()); const effect = requirePolicyEffect(input.effect); const scope = requirePolicyScope(input.scope ?? "global"); const sessionID = input.sessionID?.trim(); if (!resource) throw new NexumPermissionPolicyError("invalid_rule", "策略 resource 不能为空"); if (scope === "session" && !sessionID) throw new NexumPermissionPolicyError("missing_session", "Session 作用域的策略必须指定 Session"); const existing = await listAll(); if (existing.some((rule) => sameRule(rule, action, resource, effect, scope, sessionID))) throw new NexumPermissionPolicyError("duplicate_rule", "已存在相同的权限策略"); const now = new Date().toISOString(); const rule: NexumPermissionPolicyRule = { id: `hpr_${randomUUID()}`, action, resource, effect, scope, ...(scope === "session" ? { sessionID } : {}), createdAt: now, updatedAt: now }; await writeRecord(database, "permission-policy", rule.id, rule); return rule },
    async update(ruleID, input: NexumPermissionPolicyRuleUpdate) { const current = await readRecord<NexumPermissionPolicyRule>(database, "permission-policy", ruleID); if (!current) throw new NexumPermissionPolicyError("not_found", "权限策略不存在"); const next = { ...current, ...(input.action === undefined ? {} : { action: normalizeAction(input.action) }), ...(input.resource === undefined ? {} : { resource: redactNexumSensitiveText(input.resource.trim()) }), ...(input.effect === undefined ? {} : { effect: requirePolicyEffect(input.effect) }), updatedAt: new Date().toISOString() }; await writeRecord(database, "permission-policy", ruleID, next); return next },
    async remove(ruleID) { const current = await readRecord<NexumPermissionPolicyRule>(database, "permission-policy", ruleID); if (!current) throw new NexumPermissionPolicyError("not_found", "权限策略不存在"); await deleteRecord(database, "permission-policy", ruleID); return current },
  }
}

async function readRecord<T = unknown>(database: PostgresDatabase, namespace: string, key: string): Promise<T | undefined> { const [row] = await database.query((sql) => sql`select payload from nexum_record where namespace = ${namespace} and record_key = ${key}`) as unknown as RecordRow[]; return row ? parsePayload<T>(row.payload) : undefined }
async function listRecords<T>(database: PostgresDatabase, namespace: string): Promise<T[]> { const rows = await database.query((sql) => sql`select payload from nexum_record where namespace = ${namespace} order by record_key`); return (rows as unknown as Array<{ payload: unknown }>).map((row) => parsePayload<T>(row.payload)) }
async function listRecordKeys(database: PostgresDatabase, namespace: string): Promise<string[]> { const rows = await database.query((sql) => sql`select record_key from nexum_record where namespace = ${namespace}`); return (rows as unknown as Array<{ record_key: string }>).map((row) => row.record_key) }
async function writeRecord(database: PostgresDatabase, namespace: string, key: string, value: unknown): Promise<void> { const payload = JSON.stringify(value); await database.query((sql) => sql`insert into nexum_record (namespace, record_key, payload, updated_at) values (${namespace}, ${key}, ${payload}::jsonb, now()) on conflict (namespace, record_key) do update set payload = excluded.payload, updated_at = excluded.updated_at`) }
async function deleteRecord(database: PostgresDatabase, namespace: string, key: string): Promise<void> { await database.query((sql) => sql`delete from nexum_record where namespace = ${namespace} and record_key = ${key}`) }

function metadataKey(owner: { readonly namespace: string; readonly sessionID?: string }, skillID: string): string {
  return owner.namespace === "global" ? `global:${skillID}` : `session:${owner.sessionID}:${skillID}`
}
function parsePayload<T>(value: unknown): T { return typeof value === "string" ? JSON.parse(value) as T : value as T }
function normalizeAction(value: string): string { const action = value.trim().toLowerCase(); if (!action || (action !== "*" && (action.includes("*") || action.includes("?")))) throw new NexumPermissionPolicyError("invalid_rule", "策略 action 无效"); return action }
function requirePolicyEffect(value: string): NexumPermissionPolicyRule["effect"] { if (value !== "allow" && value !== "ask" && value !== "deny") throw new NexumPermissionPolicyError("invalid_effect", "策略效果无效"); return value }
function requirePolicyScope(value: string): NexumPermissionPolicyRule["scope"] { if (value !== "global" && value !== "session") throw new NexumPermissionPolicyError("invalid_scope", "策略作用域无效"); return value }
function sameRule(rule: NexumPermissionPolicyRule, action: string, resource: string, effect: NexumPermissionPolicyRule["effect"], scope: NexumPermissionPolicyRule["scope"], sessionID?: string): boolean { return rule.action === action && rule.resource === resource && rule.effect === effect && rule.scope === scope && rule.sessionID === sessionID }
