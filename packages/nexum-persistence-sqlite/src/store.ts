import { randomUUID } from "node:crypto"
import {
  loadNexumDefaultRolePrompt,
  NexumPermissionPolicyError,
  NexumRolePromptError,
  nexumAnyToolAction,
  normalizeMcpServerConfig,
  redactNexumSensitiveText,
  type MemoryItem,
  type MemoryPort,
  type McpCredentialStore,
  type McpCredentialStatus,
  type McpOAuthCredential,
  type McpServerScope,
  normalizeMcpServerScope,
  type McpServerConfig,
  type McpServerConfigStore,
  type MessageStore,
  type ModelMessage,
  type NexumInteractionRecord,
  type NexumInteractionStore,
  type NexumExecutionRecord,
  type NexumExecutionStore,
  type NexumIdempotencyClaimResult,
  type NexumIdempotencyRecord,
  type NexumIdempotencyStore,
  type NexumAgentMode,
  type NexumModelConfigStore,
  type NexumPermissionPolicyEffect,
  type NexumPermissionPolicyRule,
  type NexumPermissionPolicyRuleInput,
  type NexumPermissionPolicyScope,
  type NexumPermissionPolicyStore,
  type NexumRolePrompt,
  type NexumRolePromptStore,
  type NexumSkillRegistration,
  type NexumSkillRegistrationStore,
  type NexumSkillMetadata,
  type NexumSkillMetadataStore,
  type NexumSessionSkillBinding,
  type NexumSessionSkillBindingStore,
  type NexumSessionToolBinding,
  type NexumSessionToolBindingStore,
  type NexumSubagentEntry,
  type NexumSubagentStore,
  type SessionRecord,
  type SessionStore,
} from "@nexum/core"
import {
  calculateNexumExecutionElapsedMs,
  isNexumExecutionSettledStatus,
} from "@nexum/persistence/internal/execution-store"
import { NexumIdempotencyStoreError } from "@nexum/persistence"
import type { Database } from "bun:sqlite"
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
import { deleteRecord, readRecord, readRecords, writeRecord } from "./records.ts"

export function createSqliteSessionStore(database: Database): SessionStore {
  return {
    async get(sessionID) {
      const session = readRecord<SessionRecord>(database, "session", sessionID)
      return session ? normalizeSessionRecord(session) : undefined
    },
    async list() {
      return readRecords<SessionRecord>(database, "session").map(normalizeSessionRecord).sort(sortSessions)
    },
    async save(session) {
      writeRecord(database, "session", session.sessionID, normalizeSessionRecord(session))
    },
    async delete(sessionID) {
      deleteRecord(database, "session", sessionID)
    },
  }
}

function normalizeSessionRecord(session: SessionRecord): SessionRecord {
  const mode: NexumAgentMode = session.mode === "plan" ? "plan" : "build"
  return session.mode === mode ? { ...session } : { ...session, mode }
}

export function createSqliteExecutionStore(database: Database): NexumExecutionStore {
  return {
    async list() {
      return readRecords<NexumExecutionRecord>(database, "execution").sort((left, right) =>
        left.updatedAt.localeCompare(right.updatedAt) || left.executionID.localeCompare(right.executionID),
      )
    },
    async get(executionID) {
      return readRecord<NexumExecutionRecord>(database, "execution", executionID)
    },
    async claim(input) {
      const current = readRecord<NexumExecutionRecord>(database, "execution", input.executionID)
      const timestamp = new Date().toISOString()
      const record: NexumExecutionRecord = current
        ? {
            ...current,
            sessionID: input.sessionID,
            mode: input.mode,
            status: "running",
            attempt: current.attempt + 1,
            maxAttempts: input.maxAttempts,
            recoverable: true,
            updatedAt: timestamp,
            errorCode: undefined,
            ...(input.modelBindings ? { modelBindings: input.modelBindings } : {}),
          }
        : {
            executionID: input.executionID,
            sessionID: input.sessionID,
            mode: input.mode,
            status: "running",
            attempt: 1,
            maxAttempts: input.maxAttempts,
            recoverable: true,
            createdAt: timestamp,
            updatedAt: timestamp,
            ...(input.taskStartedAt ? { taskStartedAt: input.taskStartedAt } : {}),
            ...(input.modelBindings ? { modelBindings: input.modelBindings } : {}),
          }
      writeRecord(database, "execution", record.executionID, record)
      return record
    },
    async settle(executionID, status, errorCode) {
      return database.transaction(() => {
        const current = readRecord<NexumExecutionRecord>(database, "execution", executionID)
        if (!current) throw new Error("执行声明不存在")
        if (isNexumExecutionSettledStatus(current.status)) return current
        const updatedAt = new Date().toISOString()
        const taskCompletedAt = isNexumExecutionSettledStatus(status) ? updatedAt : undefined
        const taskElapsedMs = taskCompletedAt ? calculateNexumExecutionElapsedMs(current.taskStartedAt, taskCompletedAt) : undefined
        const record = {
          ...current,
          status,
          recoverable: status === "recovery_waiting",
          updatedAt,
          ...(taskCompletedAt && taskElapsedMs !== undefined ? { taskCompletedAt, taskElapsedMs } : {}),
          ...(errorCode ? { errorCode } : {}),
        }
        writeRecord(database, "execution", executionID, record)
        return record
      })()
    },
    async deleteSession(sessionID) {
      readRecords<NexumExecutionRecord>(database, "execution")
        .filter((record) => record.sessionID === sessionID)
        .forEach((record) => deleteRecord(database, "execution", record.executionID))
    },
  }
}

/** 创建使用 SQLite 记录表保存 parent-child 子代理目录的 Store。 */
export function createSqliteSubagentStore(database: Database): NexumSubagentStore {
  return {
    async list(parentSessionID) {
      return readRecords<NexumSubagentEntry>(database, "subagent")
        .filter((entry) => entry.parentSessionID === parentSessionID)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.childSessionID.localeCompare(right.childSessionID))
    },
    async listChildSessionIDs() {
      return readRecords<NexumSubagentEntry>(database, "subagent").map((entry) => entry.childSessionID).sort()
    },
    async get(childSessionID) {
      return readRecord<NexumSubagentEntry>(database, "subagent", childSessionID)
    },
    async getByIdempotency(parentSessionID, idempotencyKey) {
      return readRecords<NexumSubagentEntry>(database, "subagent").find(
        (entry) => entry.parentSessionID === parentSessionID && entry.idempotencyKey === idempotencyKey,
      )
    },
    async save(entry) {
      writeRecord(database, "subagent", entry.childSessionID, entry)
    },
    async update(childSessionID, entry) {
      if (!readRecord<NexumSubagentEntry>(database, "subagent", childSessionID)) throw new Error("子代理目录项不存在")
      writeRecord(database, "subagent", childSessionID, entry)
    },
    async delete(childSessionID) {
      deleteRecord(database, "subagent", childSessionID)
    },
  }
}

/** 创建使用 SQLite 记录表的幂等 Store；claim 在 SQLite 单写事务边界内完成。 */
export function createSqliteIdempotencyStore(database: Database): NexumIdempotencyStore {
  return {
    async get(input) {
      const record = readRecord<NexumIdempotencyRecord>(database, "idempotency", idempotencyRecordKey(input))
      return record ? { ...record, ...(record.response ? { response: { ...record.response } } : {}) } : undefined
    },
    async claim(input): Promise<NexumIdempotencyClaimResult> {
      const key = idempotencyRecordKey(input)
      const current = readRecord<NexumIdempotencyRecord>(database, "idempotency", key)
      if (current) {
        if (current.requestHash !== input.requestHash) return { created: false, conflict: true, record: current }
        return { created: false, record: current }
      }
      const timestamp = new Date().toISOString()
      const record: NexumIdempotencyRecord = { ...input, status: "pending", createdAt: timestamp, updatedAt: timestamp }
      writeRecord(database, "idempotency", key, record)
      return { created: true, record }
    },
    async settle(input) {
      const key = idempotencyRecordKey(input)
      const current = readRecord<NexumIdempotencyRecord>(database, "idempotency", key)
      if (!current) throw new NexumIdempotencyStoreError("not_found", "幂等请求不存在")
      if (current.requestHash !== input.requestHash) throw new NexumIdempotencyStoreError("conflict", "幂等请求指纹冲突")
      const record: NexumIdempotencyRecord = {
        ...current,
        status: input.status,
        updatedAt: new Date().toISOString(),
        ...(input.response ? { response: input.response } : {}),
        ...(input.errorCode ? { errorCode: input.errorCode } : {}),
      }
      writeRecord(database, "idempotency", key, record)
      return record
    },
    async deleteSession(sessionID) {
      const prefix = `session:${sessionID}`
      readRecords<NexumIdempotencyRecord>(database, "idempotency")
        .filter((record) => record.scope === prefix || record.scope.startsWith(`${prefix}:`))
        .forEach((record) => deleteRecord(database, "idempotency", idempotencyRecordKey(record)))
    },
  }
}

function idempotencyRecordKey(input: Pick<NexumIdempotencyRecord, "operation" | "scope" | "key">): string {
  return `${input.operation}\u0000${input.scope}\u0000${input.key}`
}

export function createSqliteMessageStore(database: Database): MessageStore {
  return {
    async load(sessionID) {
      return readRecord<ModelMessage[]>(database, "message", sessionID) ?? []
    },
    async save(sessionID, messages) {
      writeRecord(database, "message", sessionID, messages)
    },
    async append(sessionID, message) {
      const current = readRecord<ModelMessage[]>(database, "message", sessionID) ?? []
      if (hasMessageSource(current, message)) return false
      writeRecord(database, "message", sessionID, [...current, message])
      return true
    },
    async delete(sessionID) {
      deleteRecord(database, "message", sessionID)
    },
  }
}

function hasMessageSource(messages: readonly ModelMessage[], message: ModelMessage): boolean {
  const sourceID = "sourceID" in message ? message.sourceID : undefined
  if (!sourceID) return false
  return messages.some((current) => "sourceID" in current && current.sourceID === sourceID)
}

export function createSqliteInteractionStore(database: Database): NexumInteractionStore {
  for (const record of readRecords<NexumInteractionRecord>(database, "interaction")) {
    if (record.status === "pending") {
      writeRecord(database, "interaction", record.requestID, { ...record, status: "recovery_required", updatedAt: new Date().toISOString() })
    }
  }
  return {
    async list() {
      return readRecords<NexumInteractionRecord>(database, "interaction").sort(sortInteractions)
    },
    async get(requestID) {
      return readRecord<NexumInteractionRecord>(database, "interaction", requestID)
    },
    async save(record) {
      writeRecord(database, "interaction", record.requestID, redactInteractionRecord(record))
    },
    async delete(requestID) {
      deleteRecord(database, "interaction", requestID)
    },
    async deleteSession(sessionID) {
      const records = readRecords<NexumInteractionRecord>(database, "interaction")
      records.filter((record) => record.sessionID === sessionID).forEach((record) => deleteRecord(database, "interaction", record.requestID))
    },
  }
}

export function createSqliteModelConfigStore(database: Database): NexumModelConfigStore {
  return {
    async get() {
      const state = readSqliteModelConfigState(database)
      const model = state.defaultModelID === undefined
        ? state.models[0]
        : state.models.find((item) => item.id === state.defaultModelID)
      return model ? toLegacyConfig(model) : undefined
    },
    async getDefaultDefinition() {
      const state = readSqliteModelConfigState(database)
      const model = state.defaultModelID === undefined
        ? state.models[0]
        : state.models.find((item) => item.id === state.defaultModelID)
      return model ? toSafeDefinition(model) : undefined
    },
    async update(input) {
      const result = updateNexumModelConfig(readSqliteModelConfigState(database), input)
      writeSqliteModelConfigState(database, result.state)
      return result.config
    },
    async list() {
      return readSqliteModelConfigState(database).models.map(toSafeDefinition)
    },
    async getById(id) {
      const model = readSqliteModelConfigState(database).models.find((item) => item.id === id.trim())
      return model ? toSafeDefinition(model) : undefined
    },
    async upsert(input) {
      const result = upsertNexumModelDefinition(readSqliteModelConfigState(database), input)
      writeSqliteModelConfigState(database, result.state)
      return result.definition
    },
    async setDefault(id) {
      const result = setNexumModelConfigDefault(readSqliteModelConfigState(database), id)
      writeSqliteModelConfigState(database, result.state)
      return result.definition
    },
    async resolveCredential(id) {
      return resolveNexumModelCredential(readSqliteModelConfigState(database), id)
    },
  }
}

function readSqliteModelConfigState(database: Database): NexumModelConfigState {
  const value = readRecord<unknown>(database, "model-config", "active")
  return value === undefined ? createEmptyState() : readNexumModelConfigState(value)
}

function writeSqliteModelConfigState(database: Database, state: NexumModelConfigState): void {
  writeRecord(database, "model-config", "active", serializeNexumStoredModelConfigState(state))
}

export function createSqliteRolePromptStore(database: Database): NexumRolePromptStore {
  return {
    async get() {
      const value = readRecord<NexumRolePrompt>(database, "role-prompt", "active")
      if (value?.source === "custom") return value
      return { prompt: await loadNexumDefaultRolePrompt(), source: "default" }
    },
    async update(prompt) {
      if (!prompt.trim()) throw new NexumRolePromptError("invalid_prompt", "默认角色提示词不能为空")
      if (prompt.length > 32_000) throw new NexumRolePromptError("invalid_prompt", "默认角色提示词不能超过 32000 个字符")
      const next: NexumRolePrompt = { prompt, source: "custom", updatedAt: new Date().toISOString() }
      writeRecord(database, "role-prompt", "active", next)
      return next
    },
    async reset() {
      const next: NexumRolePrompt = { prompt: await loadNexumDefaultRolePrompt(), source: "default" }
      writeRecord(database, "role-prompt", "active", next)
      return next
    },
  }
}

export function createSqlitePermissionPolicyStore(database: Database): NexumPermissionPolicyStore {
  return {
    async list(filter) {
      return readRecords<NexumPermissionPolicyRule>(database, "permission-policy").filter((rule) => !filter?.sessionID || rule.scope === "global" || rule.sessionID === filter.sessionID).sort(sortPolicyRules)
    },
    async get(ruleID) {
      return readRecord<NexumPermissionPolicyRule>(database, "permission-policy", ruleID)
    },
    async add(input) {
      const normalized = normalizePolicyInput(input)
      const rules = readRecords<NexumPermissionPolicyRule>(database, "permission-policy")
      assertNoDuplicateRule(rules, normalized)
      const timestamp = new Date().toISOString()
      const rule = { id: `hpr_${randomUUID()}`, ...normalized, createdAt: timestamp, updatedAt: timestamp }
      writeRecord(database, "permission-policy", rule.id, rule)
      return rule
    },
    async update(ruleID, input) {
      const current = readRecord<NexumPermissionPolicyRule>(database, "permission-policy", ruleID)
      if (!current) throw new NexumPermissionPolicyError("not_found", "权限策略不存在")
      const next = {
        ...current,
        ...(input.action === undefined ? {} : { action: requirePolicyAction(input.action) }),
        ...(input.resource === undefined ? {} : { resource: requirePolicyResource(input.resource) }),
        ...(input.effect === undefined ? {} : { effect: requirePolicyEffect(input.effect) }),
        updatedAt: new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString(),
      }
      assertNoDuplicateRule(readRecords<NexumPermissionPolicyRule>(database, "permission-policy"), next, ruleID)
      writeRecord(database, "permission-policy", ruleID, next)
      return next
    },
    async remove(ruleID) {
      const current = readRecord<NexumPermissionPolicyRule>(database, "permission-policy", ruleID)
      if (!current) throw new NexumPermissionPolicyError("not_found", "权限策略不存在")
      deleteRecord(database, "permission-policy", ruleID)
      return current
    },
  }
}

export function createSqliteMemory(database: Database): MemoryPort {
  return {
    async upsert(input) {
      const key = `${input.namespace}:${input.id}`
      const previous = readRecord<MemoryItem>(database, "memory", key)
      const next: MemoryItem = {
        ...input,
        ...(input.metadata ? { metadata: { ...input.metadata } } : {}),
        createdAt: input.createdAt ?? previous?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      writeRecord(database, "memory", key, next)
      return cloneMemory(next)
    },
    async search(query = {}) {
      const text = query.text?.trim().toLocaleLowerCase()
      const matches = readRecords<MemoryItem>(database, "memory")
        .filter((item) => query.namespace === undefined || item.namespace === query.namespace)
        .filter((item) => text === undefined || item.content.toLocaleLowerCase().includes(text))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id))
      const limit = query.limit === undefined ? matches.length : Math.max(0, Math.floor(query.limit))
      return matches.slice(0, limit).map(cloneMemory)
    },
    async remove(id, namespace) {
      const items = readRecords<MemoryItem>(database, "memory")
      items.filter((item) => item.id === id && (namespace === undefined || item.namespace === namespace)).forEach((item) => deleteRecord(database, "memory", `${item.namespace}:${item.id}`))
    },
  }
}

export function createSqliteSkillRegistrationStore(database: Database): NexumSkillRegistrationStore {
  return {
    async list() {
      return readRecords<NexumSkillRegistration>(database, "skill").sort((left, right) => left.address.localeCompare(right.address))
    },
    async save(registration) {
      writeRecord(database, "skill", registration.address, registration)
    },
    async remove(address) {
      deleteRecord(database, "skill", address)
    },
  }
}

export function createSqliteSkillMetadataStore(database: Database): NexumSkillMetadataStore {
  return {
    async list(query) {
      return readRecords<NexumSkillMetadata>(database, "skill-metadata")
        .filter((metadata) => query?.namespace === undefined || metadata.namespace === query.namespace)
        .filter((metadata) => query?.sessionID === undefined || metadata.sessionID === query.sessionID)
    },
    async get(owner, skillID) {
      return readRecord<NexumSkillMetadata>(database, "skill-metadata", metadataKey(owner, skillID))
    },
    async upsert(metadata) {
      writeRecord(database, "skill-metadata", metadataKey(metadata, metadata.id), metadata)
    },
    async remove(owner, skillID) {
      deleteRecord(database, "skill-metadata", metadataKey(owner, skillID))
    },
    async deleteSession(sessionID) {
      readRecords<NexumSkillMetadata>(database, "skill-metadata")
        .filter((metadata) => metadata.sessionID === sessionID)
        .forEach((metadata) => deleteRecord(database, "skill-metadata", metadataKey(metadata, metadata.id)))
    },
  }
}

export function createSqliteSessionToolBindingStore(database: Database): NexumSessionToolBindingStore {
  return {
    async list(sessionID) {
      return readRecords<NexumSessionToolBinding>(database, "session-tool-binding")
        .filter((binding) => binding.sessionID === sessionID)
        .sort(sortSessionToolBindings)
    },
    async replace(sessionID, bindings) {
      if (bindings.some((binding) => binding.sessionID !== sessionID)) throw new Error("Session Tool binding 不属于目标 Session")
      database.transaction(() => {
        readRecords<NexumSessionToolBinding>(database, "session-tool-binding")
          .filter((binding) => binding.sessionID === sessionID)
          .forEach((binding) => deleteRecord(database, "session-tool-binding", sessionToolBindingKey(binding)))
        bindings.forEach((binding) => writeRecord(database, "session-tool-binding", sessionToolBindingKey(binding), binding))
      })()
    },
    async delete(sessionID) {
      database.transaction(() => {
        readRecords<NexumSessionToolBinding>(database, "session-tool-binding")
          .filter((binding) => binding.sessionID === sessionID)
          .forEach((binding) => deleteRecord(database, "session-tool-binding", sessionToolBindingKey(binding)))
      })()
    },
  }
}

export function createSqliteSessionSkillBindingStore(database: Database): NexumSessionSkillBindingStore {
  return {
    async list(sessionID) {
      return readRecords<NexumSessionSkillBinding>(database, "session-skill-binding")
        .filter((binding) => binding.sessionID === sessionID)
        .sort(sortSessionSkillBindings)
    },
    async replace(sessionID, bindings) {
      if (bindings.some((binding) => binding.sessionID !== sessionID)) throw new Error("Session Skill binding 不属于目标 Session")
      database.transaction(() => {
        readRecords<NexumSessionSkillBinding>(database, "session-skill-binding")
          .filter((binding) => binding.sessionID === sessionID)
          .forEach((binding) => deleteRecord(database, "session-skill-binding", sessionSkillBindingKey(binding)))
        bindings.forEach((binding) => writeRecord(database, "session-skill-binding", sessionSkillBindingKey(binding), binding))
      })()
    },
    async delete(sessionID) {
      database.transaction(() => {
        readRecords<NexumSessionSkillBinding>(database, "session-skill-binding")
          .filter((binding) => binding.sessionID === sessionID)
          .forEach((binding) => deleteRecord(database, "session-skill-binding", sessionSkillBindingKey(binding)))
      })()
    },
  }
}

function sessionToolBindingKey(binding: NexumSessionToolBinding): string {
  return `${binding.sessionID}:${binding.skillID}:${binding.providerID}`
}

function sortSessionToolBindings(left: NexumSessionToolBinding, right: NexumSessionToolBinding): number {
  return left.skillID.localeCompare(right.skillID) || left.providerID.localeCompare(right.providerID)
}

function sessionSkillBindingKey(binding: NexumSessionSkillBinding): string {
  return `${binding.sessionID}:${binding.skillID}`
}

function sortSessionSkillBindings(left: NexumSessionSkillBinding, right: NexumSessionSkillBinding): number {
  return left.skillID.localeCompare(right.skillID)
}

export function createSqliteMcpServerConfigStore(database: Database): McpServerConfigStore {
  return {
    async list() {
      return readRecords<McpServerConfig>(database, "mcp-config").sort((left, right) => left.id.localeCompare(right.id))
    },
    async get(serverID) {
      return readRecord<McpServerConfig>(database, "mcp-config", serverID)
    },
    async save(config) {
      const normalized = normalizeMcpServerConfig(config)
      writeRecord(database, "mcp-config", normalized.id, normalized)
    },
    async remove(serverID) {
      deleteRecord(database, "mcp-config", serverID)
    },
  }
}

export function createSqliteMcpCredentialStore(database: Database): McpCredentialStore {
  return {
    async get(serverID, serverScope) {
      const key = mcpCredentialKey(serverID, serverScope)
      return (await readRecord<McpOAuthCredential>(database, "mcp-credential", key)) ??
        (serverScope?.kind === "global" || serverScope === undefined
          ? readRecord<McpOAuthCredential>(database, "mcp-credential", serverID)
          : undefined)
    },
    async save(credential) {
      if (!credential.serverID.trim() || (credential.accessToken !== undefined && !credential.accessToken.trim())) {
        throw new Error("MCP OAuth 凭据缺少 Server 或 access token")
      }
      writeRecord(database, "mcp-credential", mcpCredentialKey(credential.serverID, credential.serverScope), credential)
    },
    async remove(serverID, serverScope) {
      await deleteRecord(database, "mcp-credential", mcpCredentialKey(serverID, serverScope))
      if (serverScope?.kind === "global" || serverScope === undefined) await deleteRecord(database, "mcp-credential", serverID)
    },
    async status(serverID, serverScope) {
      const credential = await this.get(serverID, serverScope)
      return sqliteCredentialStatus(credential)
    },
  }
}

function mcpCredentialKey(serverID: string, serverScope?: McpServerScope): string {
  const scope = normalizeMcpServerScope(serverScope)
  return JSON.stringify([scope.kind, scope.kind === "session" ? scope.sessionID : "", serverID])
}

function metadataKey(owner: { readonly namespace: string; readonly sessionID?: string }, skillID: string): string {
  return owner.namespace === "global" ? `global:${skillID}` : `session:${owner.sessionID}:${skillID}`
}

function sqliteCredentialStatus(credential: McpOAuthCredential | undefined): McpCredentialStatus {
  if (!credential?.accessToken) return { status: credential?.clientId ? "needs_authorization" : "missing", kind: "oauth", needsAuthorization: Boolean(credential?.clientId) }
  if (credential.expiresAt !== undefined && credential.expiresAt <= Date.now()) return { status: "expired", kind: "oauth", expiresAt: credential.expiresAt }
  return { status: "configured", kind: "oauth", ...(credential.expiresAt !== undefined ? { expiresAt: credential.expiresAt } : {}) }
}

function normalizePolicyInput(input: NexumPermissionPolicyRuleInput) {
  const scope = requirePolicyScope(input.scope ?? "global")
  const sessionID = input.sessionID?.trim()
  if (scope === "session" && !sessionID) throw new NexumPermissionPolicyError("missing_session", "Session 作用域的策略必须指定 Session")
  return { action: requirePolicyAction(input.action), resource: requirePolicyResource(input.resource), effect: requirePolicyEffect(input.effect), scope, ...(scope === "session" ? { sessionID } : {}) }
}

function requirePolicyAction(value: string): string {
  const action = value.trim().toLowerCase()
  if (!action || action !== nexumAnyToolAction && (action.includes("*") || action.includes("?"))) throw new NexumPermissionPolicyError("invalid_rule", "策略 action 无效")
  return action
}

function requirePolicyResource(value: string): string {
  const resource = redactNexumSensitiveText(value.trim())
  if (!resource) throw new NexumPermissionPolicyError("invalid_rule", "策略 resource 不能为空")
  return resource
}

function requirePolicyEffect(value: string): NexumPermissionPolicyEffect {
  if (value !== "allow" && value !== "ask" && value !== "deny") throw new NexumPermissionPolicyError("invalid_effect", "策略效果必须是 allow、ask 或 deny")
  return value
}

function requirePolicyScope(value: string): NexumPermissionPolicyScope {
  if (value !== "global" && value !== "session") throw new NexumPermissionPolicyError("invalid_scope", "策略作用域必须是 global 或 session")
  return value
}

function assertNoDuplicateRule(rules: readonly NexumPermissionPolicyRule[], candidate: NexumPermissionPolicyRule | ReturnType<typeof normalizePolicyInput>, ignoreRuleID?: string): void {
  if (rules.some((rule) => rule.id !== ignoreRuleID && rule.action === candidate.action && rule.resource === candidate.resource && rule.effect === candidate.effect && rule.scope === candidate.scope && rule.sessionID === candidate.sessionID)) {
    throw new NexumPermissionPolicyError("duplicate_rule", "已存在相同的权限策略")
  }
}

function redactInteractionRecord(record: NexumInteractionRecord): NexumInteractionRecord {
  if (record.kind === "permission") return { ...record, resource: redactNexumSensitiveText(record.resource), ...(record.reason === undefined ? {} : { reason: redactNexumSensitiveText(record.reason) }) }
  return { ...record, questions: record.questions.map((item) => ({ ...item, options: item.options.map((option) => ({ ...option, label: redactNexumSensitiveText(option.label), description: redactNexumSensitiveText(option.description) })) })) }
}

function sortSessions(left: SessionRecord, right: SessionRecord): number {
  return right.updatedAt.localeCompare(left.updatedAt) || left.sessionID.localeCompare(right.sessionID)
}

function sortInteractions(left: NexumInteractionRecord, right: NexumInteractionRecord): number {
  return left.createdAt.localeCompare(right.createdAt) || left.requestID.localeCompare(right.requestID)
}

function sortPolicyRules(left: NexumPermissionPolicyRule, right: NexumPermissionPolicyRule): number {
  return left.scope.localeCompare(right.scope) || left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
}

function cloneMemory(item: MemoryItem): MemoryItem {
  return { ...item, ...(item.metadata ? { metadata: { ...item.metadata } } : {}) }
}
