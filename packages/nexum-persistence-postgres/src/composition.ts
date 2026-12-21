import type { NexumLocale } from "@nexum/core"
import type { NexumPersistence } from "@nexum/persistence"
import { atomicDeletePostgresSession } from "./delete.ts"
import { createPostgresDatabase, type PostgresDatabaseOptions } from "./database.ts"
import { createPostgresEventHub } from "./events.ts"
import { migratePostgresDatabase } from "./migrations.ts"
import {
  createPostgresLocaleStore,
  createPostgresMcpCredentialStore,
  createPostgresMcpServerConfigStore,
  createPostgresMemory,
  createPostgresModelConfigStore,
  createPostgresPermissionPolicyStore,
  createPostgresRolePromptStore,
  createPostgresSkillRegistrationStore,
  createPostgresSkillMetadataStore,
} from "./record-stores.ts"
import { createPostgresExecutionStore, createPostgresInteractionStore, createPostgresMessageStore, createPostgresSessionStore, createPostgresSubagentStore } from "./stores.ts"
import { createPostgresSessionSkillBindingStore } from "./session-skill-binding-store.ts"
import { createPostgresSessionToolBindingStore } from "./session-tool-binding-store.ts"
import { createPostgresIdempotencyStore } from "./idempotency-store.ts"
import { createPostgresNotificationStore } from "./notification-store.ts"
import { createPostgresWorkspaceLifecycleStores } from "./workspace-lifecycle-store.ts"
import { createPostgresOrchestrationStore } from "./orchestration-store.ts"
import { createPostgresExecutionJournalStore } from "./execution-journal-store.ts"

export interface PostgresPersistenceOptions extends PostgresDatabaseOptions { readonly locale?: NexumLocale }

export interface PostgresPersistence extends NexumPersistence { readonly close: () => Promise<void> }

/**
 * 创建 PostgreSQL Persistence 组合。
 *
 * @param options - PostgreSQL 连接配置
 * @returns PostgreSQL Persistence 组合
 * @author lvdaxianer@yeah.net
 * @date 2026-12-05
 */
export async function createPostgresPersistence(options: PostgresPersistenceOptions = {}): Promise<PostgresPersistence> {
  const database = await createPostgresDatabase({ ...options, databaseUrl: options.databaseUrl ?? process.env.NEXUM_POSTGRES_URL })
  try {
    await migratePostgresDatabase(database)
    const eventHub = createPostgresEventHub(database)
    await eventHub.ready?.()
    return {
      executionStore: createPostgresExecutionStore(database),
      executionJournal: createPostgresExecutionJournalStore(database),
      idempotencyStore: createPostgresIdempotencyStore(database),
      notificationStore: createPostgresNotificationStore(database),
      sessionStore: createPostgresSessionStore(database),
      messageStore: createPostgresMessageStore(database),
      interactionStore: await createPostgresInteractionStore(database),
      modelConfig: createPostgresModelConfigStore(database),
      rolePrompt: createPostgresRolePromptStore(database),
      eventHub,
      permissionPolicyStore: createPostgresPermissionPolicyStore(database),
      memory: createPostgresMemory(database),
      skillRegistrationStore: createPostgresSkillRegistrationStore(database),
      skillMetadataStore: createPostgresSkillMetadataStore(database),
      sessionToolBindingStore: createPostgresSessionToolBindingStore(database),
      sessionSkillBindingStore: createPostgresSessionSkillBindingStore(database),
      localeStore: createPostgresLocaleStore(database, options.locale),
      mcpConfigStore: createPostgresMcpServerConfigStore(database),
      mcpCredentialStore: createPostgresMcpCredentialStore(database),
      subagentStore: createPostgresSubagentStore(database),
      workspaceLifecycle: createPostgresWorkspaceLifecycleStores(database),
      orchestrationStore: createPostgresOrchestrationStore(database),
      atomicDelete: (sessionID) => atomicDeletePostgresSession(database, sessionID),
      close: database.close,
    }
  } catch (error) {
    await database.close().catch(() => undefined)
    throw error
  }
}
