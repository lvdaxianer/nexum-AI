/** Nexum Runtime 的持久化能力组合工厂。 */

import { join } from "node:path"
import type {
  McpCredentialStore,
  McpServerConfigStore,
  MemoryPort,
  MessageStore,
  NexumInteractionStore,
  NexumIdempotencyStore,
  NexumExecutionStore,
  NexumExecutionJournalStore,
  NexumPromptQueueStore,
  NexumGoalStore,
  NexumCapabilityManifestStore,
  NexumLocale,
  NexumLocaleStore,
  NexumModelConfigStore,
  NexumNotificationStore,
  NexumPermissionPolicyStore,
  NexumRolePromptStore,
  NexumSkillRegistrationStore,
  NexumSkillMetadataStore,
  NexumSessionSkillBindingStore,
  NexumSessionToolBindingStore,
  NexumSubagentStore,
  NexumWorkspaceLifecycleStores,
  NexumOrchestrationStore,
  SessionStore,
} from "@nexum/core"
import { createFileInteractionStore, createInMemoryInteractionStore } from "./interaction-store.ts"
import { createFileMemory } from "./memory.ts"
import { createInMemoryMemory } from "./in-memory-memory.ts"
import {
  createFileMcpCredentialStore,
  createFileMcpServerConfigStore,
  createInMemoryMcpCredentialStore,
  createInMemoryMcpServerConfigStore,
} from "./mcp-store.ts"
import { createFileMessageStore, createInMemoryMessageStore } from "./message-store.ts"
import { createFileModelConfigStore, createNexumModelConfigStore } from "./model-config.ts"
import { createFilePermissionPolicyStore, createInMemoryPermissionPolicyStore } from "./permission-policy-store.ts"
import { createFileRolePromptStore, createNexumRolePromptStore } from "./role-prompt.ts"
import { createFileSessionStore, createInMemorySessionStore } from "./session-store.ts"
import { createFileSkillRegistrationStore, createInMemorySkillRegistrationStore } from "./skill-registration-store.ts"
import { createFileSkillMetadataStore, createInMemorySkillMetadataStore } from "./skill-metadata-store.ts"
import { createNexumEventHub, type NexumEventHub } from "./events.ts"
import { createFileExecutionStore, createInMemoryExecutionStore } from "./execution-store.ts"
import { createFileExecutionJournalStore, createInMemoryExecutionJournalStore } from "./execution-journal-store.ts"
import { createFilePromptQueueStore, createInMemoryPromptQueueStore } from "./prompt-queue-store.ts"
import { createFileIdempotencyStore, createInMemoryIdempotencyStore } from "./idempotency-store.ts"
import { createFileSessionToolBindingStore, createInMemorySessionToolBindingStore } from "./session-tool-binding-store.ts"
import { createFileSessionSkillBindingStore, createInMemorySessionSkillBindingStore } from "./session-skill-binding-store.ts"
import { createFileLocaleStore, createInMemoryLocaleStore } from "./locale-store.ts"
import { createFileSubagentStore, createInMemorySubagentStore } from "./subagent-store.ts"
import { createFileGoalStore, createInMemoryGoalStore } from "./goal-store.ts"
import { createFileCapabilityManifestStore, createInMemoryCapabilityManifestStore } from "./capability-manifest-store.ts"
import { createFileWorkspaceLifecycleStores, createInMemoryWorkspaceLifecycleStores } from "./workspace-lifecycle-store.ts"
import { createFileOrchestrationStore, createInMemoryOrchestrationStore } from "./orchestration-store.ts"
import { createFileNotificationStore, createInMemoryNotificationStore } from "./notification-store.ts"

/** Runtime 需要的完整持久化能力组合。 */
export interface NexumPersistence {
  readonly executionStore: NexumExecutionStore
  readonly executionJournal?: NexumExecutionJournalStore
  readonly promptQueueStore?: NexumPromptQueueStore
  readonly goalStore?: NexumGoalStore
  readonly capabilityManifestStore?: NexumCapabilityManifestStore
  readonly idempotencyStore: NexumIdempotencyStore
  readonly sessionStore: SessionStore
  readonly messageStore: MessageStore
  readonly interactionStore: NexumInteractionStore
  readonly modelConfig: NexumModelConfigStore
  readonly rolePrompt: NexumRolePromptStore
  readonly eventHub: NexumEventHub
  readonly permissionPolicyStore: NexumPermissionPolicyStore
  readonly memory: MemoryPort
  readonly skillRegistrationStore: NexumSkillRegistrationStore
  readonly skillMetadataStore: NexumSkillMetadataStore
  readonly sessionToolBindingStore: NexumSessionToolBindingStore
  readonly sessionSkillBindingStore: NexumSessionSkillBindingStore
  readonly localeStore: NexumLocaleStore
  readonly mcpConfigStore: McpServerConfigStore
  readonly mcpCredentialStore: McpCredentialStore
  readonly subagentStore: NexumSubagentStore
  readonly workspaceLifecycle?: NexumWorkspaceLifecycleStores
  readonly orchestrationStore?: NexumOrchestrationStore
  readonly notificationStore?: NexumNotificationStore
  readonly atomicDelete?: (sessionID: string) => Promise<void>
}

/** 文件持久化组合的路径配置。 */
export interface FilePersistenceOptions {
  readonly dataDirectory?: string
  readonly sessionFile?: string
  readonly messageFile?: string
  readonly interactionFile?: string
  readonly modelConfigFile?: string
  readonly rolePromptFile?: string
  readonly skillRegistryFile?: string
  readonly skillMetadataFile?: string
  readonly permissionPolicyFile?: string
  readonly eventFile?: string
  readonly memoryFile?: string
  readonly mcpConfigFile?: string
  readonly mcpCredentialFile?: string
  readonly executionFile?: string
  readonly executionJournalFile?: string
  readonly promptQueueFile?: string
  readonly goalFile?: string
  readonly capabilityManifestFile?: string
  readonly idempotencyFile?: string
  readonly sessionToolBindingFile?: string
  readonly sessionSkillBindingFile?: string
  readonly localeFile?: string
  readonly subagentFile?: string
  readonly workspaceLifecycleFile?: string
  readonly orchestrationFile?: string
  readonly notificationFile?: string
  readonly locale?: NexumLocale
}

/**
 * 创建本地文件持久化组合。
 *
 * @param options - 数据目录和可选文件路径
 * @returns 使用同一数据目录的文件 Store 组合
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
export function createFilePersistence(options: FilePersistenceOptions = {}): NexumPersistence {
  const directory = options.dataDirectory ?? join(process.cwd(), ".nexum")
  return {
    executionStore: createFileExecutionStore({ filePath: options.executionFile ?? join(directory, "executions.json") }),
    executionJournal: createFileExecutionJournalStore({ filePath: options.executionJournalFile ?? join(directory, "execution-journal.json") }),
    promptQueueStore: createFilePromptQueueStore({ filePath: options.promptQueueFile ?? join(directory, "prompt-queue.json") }),
    goalStore: createFileGoalStore({ filePath: options.goalFile ?? join(directory, "goals.json") }),
    capabilityManifestStore: createFileCapabilityManifestStore({ filePath: options.capabilityManifestFile ?? join(directory, "capability-manifests.json") }),
    idempotencyStore: createFileIdempotencyStore({ filePath: options.idempotencyFile ?? join(directory, "idempotency.json") }),
    sessionStore: createFileSessionStore({ filePath: options.sessionFile ?? join(directory, "sessions.json") }),
    messageStore: createFileMessageStore({ filePath: options.messageFile ?? join(directory, "messages.json") }),
    interactionStore: createFileInteractionStore({ filePath: options.interactionFile ?? join(directory, "interactions.json") }),
    modelConfig: createFileModelConfigStore({ filePath: options.modelConfigFile ?? join(directory, "model-config.json") }),
    rolePrompt: createFileRolePromptStore({ filePath: options.rolePromptFile ?? join(directory, "role-prompt.json") }),
    eventHub: createNexumEventHub({ filePath: options.eventFile ?? join(directory, "events.json") }),
    permissionPolicyStore: createFilePermissionPolicyStore({
      filePath: options.permissionPolicyFile ?? join(directory, "permission-policies.json"),
    }),
    memory: createFileMemory({ filePath: options.memoryFile ?? join(directory, "memory.json") }),
    skillRegistrationStore: createFileSkillRegistrationStore({
      filePath: options.skillRegistryFile ?? join(directory, "skills.json"),
    }),
    skillMetadataStore: createFileSkillMetadataStore({
      filePath: options.skillMetadataFile ?? join(directory, "skill-metadata.json"),
    }),
    sessionToolBindingStore: createFileSessionToolBindingStore({
      filePath: options.sessionToolBindingFile ?? join(directory, "session-tool-bindings.json"),
    }),
    sessionSkillBindingStore: createFileSessionSkillBindingStore({
      filePath: options.sessionSkillBindingFile ?? join(directory, "session-skill-bindings.json"),
    }),
    localeStore: createFileLocaleStore({
      filePath: options.localeFile ?? join(directory, "locale.json"),
      ...(options.locale ? { initialLocale: options.locale } : {}),
    }),
    mcpConfigStore: createFileMcpServerConfigStore({ filePath: options.mcpConfigFile ?? join(directory, "mcp-config.json") }),
    mcpCredentialStore: createFileMcpCredentialStore({
      filePath: options.mcpCredentialFile ?? join(directory, "mcp-credentials.json"),
    }),
    subagentStore: createFileSubagentStore({ filePath: options.subagentFile ?? join(directory, "subagents.json") }),
    workspaceLifecycle: createFileWorkspaceLifecycleStores({ filePath: options.workspaceLifecycleFile ?? join(directory, "workspace-lifecycle.json") }),
    orchestrationStore: createFileOrchestrationStore({ filePath: options.orchestrationFile ?? join(directory, "orchestration.json") }),
    notificationStore: createFileNotificationStore({ filePath: options.notificationFile ?? join(directory, "notifications.json") }),
  }
}

/**
 * 创建不落盘的进程内存储组合。
 *
 * @param options - 内存 Runtime 的初始 locale
 * @returns 每次创建都彼此隔离的内存 Store 组合
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
export function createMemoryPersistence(options: { readonly locale?: NexumLocale } = {}): NexumPersistence {
  return {
    executionStore: createInMemoryExecutionStore(),
    executionJournal: createInMemoryExecutionJournalStore(),
    promptQueueStore: createInMemoryPromptQueueStore(),
    goalStore: createInMemoryGoalStore(),
    capabilityManifestStore: createInMemoryCapabilityManifestStore(),
    idempotencyStore: createInMemoryIdempotencyStore(),
    sessionStore: createInMemorySessionStore(),
    messageStore: createInMemoryMessageStore(),
    interactionStore: createInMemoryInteractionStore(),
    modelConfig: createNexumModelConfigStore(),
    rolePrompt: createNexumRolePromptStore(),
    eventHub: createNexumEventHub(),
    permissionPolicyStore: createInMemoryPermissionPolicyStore(),
    memory: createInMemoryMemory(),
    skillRegistrationStore: createInMemorySkillRegistrationStore(),
    skillMetadataStore: createInMemorySkillMetadataStore(),
    sessionToolBindingStore: createInMemorySessionToolBindingStore(),
    sessionSkillBindingStore: createInMemorySessionSkillBindingStore(),
    localeStore: createInMemoryLocaleStore(options.locale),
    mcpConfigStore: createInMemoryMcpServerConfigStore(),
    mcpCredentialStore: createInMemoryMcpCredentialStore(),
    subagentStore: createInMemorySubagentStore(),
    workspaceLifecycle: createInMemoryWorkspaceLifecycleStores(),
    orchestrationStore: createInMemoryOrchestrationStore(),
    notificationStore: createInMemoryNotificationStore(),
  }
}
