import { createPersistentWorkspaceLifecycleStores, type NexumPersistence } from "@nexum/persistence"
import type { NexumLocale, NexumWorkspaceLifecycleSnapshot } from "@nexum/core"
import type { Database } from "bun:sqlite"
import { openNexumSqliteDatabase, type NexumSqliteDatabase } from "./database.ts"
import { createSqliteEventHub } from "./events.ts"
import {
  createSqliteInteractionStore,
  createSqliteIdempotencyStore,
  createSqliteExecutionStore,
  createSqliteMcpCredentialStore,
  createSqliteMcpServerConfigStore,
  createSqliteMemory,
  createSqliteMessageStore,
  createSqliteModelConfigStore,
  createSqlitePermissionPolicyStore,
  createSqliteRolePromptStore,
  createSqliteSessionStore,
  createSqliteSkillRegistrationStore,
  createSqliteSkillMetadataStore,
  createSqliteSessionSkillBindingStore,
  createSqliteSessionToolBindingStore,
  createSqliteSubagentStore,
} from "./store.ts"
import { createSqliteOrchestrationStore } from "./orchestration-store.ts"
import { createSqliteExecutionJournalStore } from "./execution-journal-store.ts"
import { createSqliteLocaleStore } from "./locale-store.ts"
import { createSqliteNotificationStore } from "./notification-store.ts"
import { readRecords, writeRecord } from "./records.ts"

export interface SqlitePersistenceOptions {
  readonly databasePath?: string
  readonly locale?: NexumLocale
}

export interface SqlitePersistence extends NexumPersistence {
  readonly databasePath: string
  readonly close: () => void
}

export async function createSqlitePersistence(options: SqlitePersistenceOptions = {}): Promise<SqlitePersistence> {
  const database = await openNexumSqliteDatabase(options.databasePath ?? ".nexum/nexum.db")
  return composeSqlitePersistence(database, options.locale)
}

function composeSqlitePersistence(database: NexumSqliteDatabase, initialLocale: SqlitePersistenceOptions["locale"]): SqlitePersistence {
  const eventHub = createSqliteEventHub(database.database)
  return {
    databasePath: database.databasePath,
    close: database.close,
    executionStore: createSqliteExecutionStore(database.database),
    executionJournal: createSqliteExecutionJournalStore(database.database),
    idempotencyStore: createSqliteIdempotencyStore(database.database),
    sessionStore: createSqliteSessionStore(database.database),
    localeStore: createSqliteLocaleStore(database.database, initialLocale),
    messageStore: createSqliteMessageStore(database.database),
    interactionStore: createSqliteInteractionStore(database.database),
    modelConfig: createSqliteModelConfigStore(database.database),
    rolePrompt: createSqliteRolePromptStore(database.database),
    eventHub,
    permissionPolicyStore: createSqlitePermissionPolicyStore(database.database),
    memory: createSqliteMemory(database.database),
    skillRegistrationStore: createSqliteSkillRegistrationStore(database.database),
    skillMetadataStore: createSqliteSkillMetadataStore(database.database),
    sessionSkillBindingStore: createSqliteSessionSkillBindingStore(database.database),
    sessionToolBindingStore: createSqliteSessionToolBindingStore(database.database),
    mcpConfigStore: createSqliteMcpServerConfigStore(database.database),
    mcpCredentialStore: createSqliteMcpCredentialStore(database.database),
    subagentStore: createSqliteSubagentStore(database.database),
    workspaceLifecycle: createSqliteWorkspaceLifecycleStores(database.database),
    orchestrationStore: createSqliteOrchestrationStore(database.database),
    notificationStore: createSqliteNotificationStore(database.database),
    atomicDelete: async (sessionID) => {
      database.transaction(() => {
        database.database.query("DELETE FROM nexum_record WHERE (namespace IN ('session', 'message') AND record_key = $sessionID) OR (namespace IN ('interaction', 'execution', 'session-tool-binding', 'session-skill-binding', 'skill-metadata', 'subagent', 'orchestration', 'execution-journal', 'workspace-attempt', 'workspace-workspace') AND (record_key = $sessionID OR json_extract(payload, '$.sessionID') = $sessionID OR json_extract(payload, '$.parentSessionID') = $sessionID OR json_extract(payload, '$.execution.parentExecution.sessionID') = $sessionID OR record_key LIKE 'session:' || $sessionID || ':%'))").run({ $sessionID: sessionID })
        void eventHub.delete(sessionID)
      })
    },
  }
}

export function createSqliteWorkspaceLifecycleStores(database: Database) {
  return createPersistentWorkspaceLifecycleStores({
    async read() {
      return {
        workItems: readRecords<NexumWorkspaceLifecycleSnapshot["workItems"][number]>(database, "workspace-work-item"),
        missions: readRecords<NexumWorkspaceLifecycleSnapshot["missions"][number]>(database, "workspace-mission"),
        attempts: readRecords<NexumWorkspaceLifecycleSnapshot["attempts"][number]>(database, "workspace-attempt"),
        workspaces: readRecords<NexumWorkspaceLifecycleSnapshot["workspaces"][number]>(database, "workspace-workspace"),
      }
    },
    async write(snapshot) {
      database.transaction(() => {
        ["workspace-work-item", "workspace-mission", "workspace-attempt", "workspace-workspace"].forEach((namespace) => {
          database.query("DELETE FROM nexum_record WHERE namespace = $namespace").run({ $namespace: namespace })
        })
        snapshot.workItems.forEach((record) => writeRecord(database, "workspace-work-item", record.workItemID, record))
        snapshot.missions.forEach((record) => writeRecord(database, "workspace-mission", record.missionID, record))
        snapshot.attempts.forEach((record) => writeRecord(database, "workspace-attempt", record.attemptID, record))
        snapshot.workspaces.forEach((record) => writeRecord(database, "workspace-workspace", record.workspaceID, record))
      })()
    },
  })
}
