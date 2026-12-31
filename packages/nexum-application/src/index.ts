/** Nexum 应用编排和 Runtime 组合器。 */

import {
  createNexumCodingLoop,
  createNexumModelProbePort,
  createNexumPermissionBroker,
  createNexumSessionService,
  createNexumRuntime,
  createNexumSkillInvocationPort,
  createNexumPluginInvocationPort,
  createNexumAgentRegistry,
  createNexumAgentCoordinator,
  createNexumAgentExecutor,
  createMcpRegistry,
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  McpError,
  NexumBrowserError,
  NexumRunError,
  NexumSessionError,
  canonicalizeMcpServerIdentity,
  normalizeMcpServerConfig,
  type EventSink,
  type RuntimeEvent,
  type NexumCodingLoop,
  type NexumCodingLoopTerminalReason,
  type NexumLoopHookPort,
  type NexumLoopHookInput,
  type NexumLoopHookOrchestrationContext,
  type NexumInteractionStore,
  type NexumExecutionStore,
  type NexumExecutionJournalStore,
  type NexumGoalStore,
  type NexumGoalVerifier,
  type NexumNotificationStore,
  type NexumCapabilityManifestStore,
  type NexumPromptQueueStore,
  type NexumModelConfigStore,
  type NexumModelAdapterRegistry,
  type NexumModelProtocolRegistry,
  type NexumSessionService,
  type NexumSkillInvocationPort,
  type NexumPluginInvocationPort,
  type NexumSkillRegistry,
  type HostPort,
  type McpPort,
  type McpConnector,
  type McpCredentialStore,
  type McpCredentialStatus,
  type McpOAuthControlPort,
  type McpRegistry,
  type McpServer,
  type McpServerScope,
  type McpServerConfigStore,
  type McpServerConfig,
  type NexumLocalFunctionProvider,
  type MemoryPort,
  type ModelPort,
  type NexumSessionTitleGenerator,
  type NexumAttachmentInterpreter,
  type NexumAttachmentResourcePort,
  type MessageStore,
  type NexumCapability,
  type NexumAgentMode,
  type NexumLocale,
  type NexumLocaleStore,
  type NexumModelProbePort,
  type NexumModelSnapshotPort,
  type NexumProviderCatalogPort,
  type NexumPermissionBroker,
  type NexumPermissionPolicyStore,
  type NexumQuestionPort,
  type NexumRolePromptStore,
  type NexumSkillRegistrationStore,
  type NexumSkillMetadataStore,
  type NexumSkillToolProvider,
  type NexumToolCatalogResolver,
  type NexumToolResolver,
  type NexumResourceSpacePort,
  type ToolRequest,
  type ToolPort,
  type NexumRuntime,
  type NexumAgentAdapter,
  type NexumAgentRegistry,
  type NexumAgentCoordinator,
  type NexumAgentExecutor,
  type NexumSubagentCoordinator,
  type NexumSubagentEntry,
  type NexumSubagentParentTerminalReason,
  type NexumSubagentStore,
  type NexumSubagentWorkspaceManager,
  type ContextCompactionPort,
  type SessionStore,
  type NexumSessionCreateInput,
  type NexumBuiltinSkillInput,
  type NexumOrchestrationPlan,
  type NexumOrchestrationExecution,
  type NexumOrchestrationStore,
} from "@nexum/core"
import { createHash } from "node:crypto"
import { createNexumQuestionPort } from "./context.ts"
import { createNexumSkillRegistry } from "./skill-registry.ts"
import { createNexumPluginRegistry } from "./plugin-registry.ts"
import { createNexumPluginModelPort, createNexumPluginRuntime } from "./plugin-runtime.ts"
import type { NexumApplicationPluginRegistry } from "./plugin-registry.ts"
import type { NexumPluginRuntime } from "./plugin-runtime.ts"
import { createNexumLocalFunctionRegistry, type NexumLocalFunctionRegistry } from "./local-functions.ts"
import { createNexumResourceSpacePort } from "./resource-space.ts"
import { createNexumToolRegistry } from "./local-tools.ts"
import type { NexumMcpProviderResolver } from "./mcp-provider.ts"
import { createNexumMcpProviderResolver } from "./mcp-provider.ts"
import { createNexumConfiguredAttachmentInterpreter, createNexumConfiguredCodingLoop } from "./configured-loop.ts"
import { createNexumSessionTitleGenerator } from "./session-title.ts"
import { createNexumSessionToolRuntime, type NexumSessionToolRuntime } from "./session-tool-runtime.ts"
import { createNexumSubagentRuntime } from "./subagent-runtime.ts"
import { createNexumLocalSubagentWorkspaceManager } from "./subagent-workspace.ts"
import { createNexumOrchestrationExecutor, NexumOrchestrationExecutorError, type NexumOrchestrationExecutor } from "./orchestration-executor.ts"
import {
  createNexumApplicationModelCatalog,
  createNexumApplicationModelRuntime,
  createNexumApplicationModelSnapshot,
} from "./model-pools.ts"
import type { NexumApplicationModelCatalog, NexumApplicationModelCatalogInput } from "./model-pools.ts"
import { createNexumLocalForkAdapter } from "./local-fork-adapter.ts"
import { createNexumApplicationBrowserRuntime, createNexumBrowserRuntimeEventSink } from "./browser-runtime.ts"
import { createNexumBrowserToolRuntime } from "./browser-tool-runtime.ts"
import type { NexumApplicationBrowserRuntime, NexumApplicationBrowserRuntimeOptions, NexumBrowserPassthroughOptions } from "./browser-runtime.ts"
import type { NexumBrowserToolRuntime } from "./browser-tool-runtime.ts"
export { createNexumLocalForkAdapter } from "./local-fork-adapter.ts"
export type {
  NexumLocalForkAdapter,
  NexumLocalForkAdapterOptions,
} from "./local-fork-adapter.ts"
import {
  createNexumSessionSkillInvocationPort,
  createNexumSessionSkillRuntime,
  type NexumSessionSkillRuntime,
} from "./session-skill-runtime.ts"
import { createNotificationAwareEventHub, createNexumNotificationService } from "./notification-runtime.ts"
import type { NexumNotificationService } from "./notification-runtime.ts"
export { createNexumMcpProviderResolver }
export { createNexumLocalSubagentWorkspaceManager } from "./subagent-workspace.ts"
export { createNexumWorkspaceLifecycleService } from "./workspace-lifecycle.ts"
export { createNexumFilesystemWorkspaceProvider } from "./workspace-provider.ts"
export { createNexumGitWorkspaceProvider } from "./workspace-provider.ts"
export type { NexumWorkspaceProvider } from "@nexum/core"
export type {
  NexumTodoCreateInput,
  NexumTodoCreation,
  NexumWorkspaceLifecycleEvent,
  NexumWorkspaceLifecycleService,
  NexumWorkspaceLifecycleServiceOptions,
  NexumWorkspaceRequestInput,
} from "./workspace-lifecycle.ts"
export type { NexumMcpProviderAdapter, NexumMcpProviderRequest, NexumMcpProviderResolver } from "./mcp-provider.ts"
export { createNexumSessionToolRuntime } from "./session-tool-runtime.ts"
export type { NexumSessionToolCatalog, NexumSessionToolRuntime, NexumSessionToolRuntimeOptions, NexumToolGroupVisibilityResolver } from "./session-tool-runtime.ts"
export { createNexumApplicationBrowserRuntime, createNexumBrowserRuntimeEventSink } from "./browser-runtime.ts"
export type { NexumApplicationBrowserRuntime, NexumApplicationBrowserRuntimeOptions, NexumBrowserPassthroughOptions } from "./browser-runtime.ts"
export { createNexumBrowserToolRuntime } from "./browser-tool-runtime.ts"
export type { NexumBrowserToolRuntime } from "./browser-tool-runtime.ts"
export { loadNexumMcpToolCatalog } from "./mcp-tool-catalog.ts"
export type { NexumMcpServerSelection, NexumMcpToolBinding, NexumMcpToolCatalog, NexumMcpToolCatalogOptions, NexumMcpToolSource } from "./mcp-tool-catalog.ts"
export { createNexumSessionSkillRuntime } from "./session-skill-runtime.ts"
export { createNexumSessionSkillInvocationPort } from "./session-skill-runtime.ts"
export type { NexumSessionSkillRuntime, NexumSessionSkillRuntimeOptions, NexumSessionSkillState } from "./session-skill-runtime.ts"
export {
  createNexumNotificationService,
  createNotificationAwareEventHub,
  mapRuntimeEventToNotification,
} from "./notification-runtime.ts"
export type {
  NexumNotificationListInput,
  NexumNotificationListener,
  NexumNotificationMarkAllReadInput,
  NexumNotificationReadAllResult,
  NexumNotificationService,
  NexumNotificationServiceOptions,
} from "./notification-runtime.ts"
import {
  createFilePersistence,
  createFilePermissionPolicyStore,
  createFileRolePromptStore,
  createFileMcpCredentialStore,
  createFileMcpServerConfigStore,
} from "@nexum/persistence-file"
import { createMemoryPersistence } from "@nexum/persistence-memory"
import { createInMemoryPromptQueueStore } from "@nexum/persistence-memory"
import { createInMemoryExecutionJournalStore } from "@nexum/persistence-memory"
import { createInMemoryGoalStore } from "@nexum/persistence-memory"
import { createInMemoryCapabilityManifestStore } from "@nexum/persistence-memory"
import { createSqlitePersistence } from "@nexum/persistence-sqlite"
import { createPostgresPersistence } from "@nexum/persistence-postgres"
import type { FilePersistenceOptions } from "@nexum/persistence-file"
import type { SqlitePersistenceOptions } from "@nexum/persistence-sqlite"
import type { PostgresPersistenceOptions } from "@nexum/persistence-postgres"
import type { NexumEventHub, NexumPersistence } from "@nexum/persistence"
import { createInMemoryNotificationStore } from "@nexum/persistence"
import { join } from "node:path"
import {
  createLocalDirectoryValidator,
  createLocalHostAdapter,
  createMcpOAuthManager,
  createMcpOAuthProvider,
  createMcpSdkConnector,
  createNexumConfiguredModelPort,
  createNexumIntegrationAdapterRegistry,
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialProviderCatalog,
} from "@nexum/integrations"
import type { NexumSandboxOptions } from "@nexum/integrations"
import {
  createNexumWebBindingRegistry,
  NexumWebError,
  type NexumWebBinding,
  type NexumWebBindingRegistry,
  type NexumWebBindingRegistryOptions,
} from "@nexum/web"

export { createNexumQuestionPort } from "./context.ts"
export type { NexumQuestionPortOptions } from "./context.ts"
export type { NexumSandboxOptions } from "@nexum/integrations"
export { createNexumSkillRegistry } from "./skill-registry.ts"
export type { NexumSkillRegistryOptions } from "./skill-registry.ts"
export {
  createLocalPluginSource,
  createNexumInProcessPluginSource,
  createNexumPluginRegistry,
  NexumPluginLoaderError,
} from "./plugin-registry.ts"
export type {
  NexumApplicationPluginPackage,
  NexumApplicationPluginRegistry,
  NexumInProcessPluginDefinition,
  NexumPluginLoaderErrorCode,
  NexumPluginRegistryOptions,
  NexumPluginSource,
  NexumPluginSourceCandidate,
} from "./plugin-registry.ts"
export { createNexumPluginModelPort, createNexumPluginRuntime, NexumPluginRuntimeError } from "./plugin-runtime.ts"
export type {
  NexumActivePlugin,
  NexumPluginEntrypoint,
  NexumPluginHook,
  NexumPluginLoopHook,
  NexumPluginMount,
  NexumPluginMountContext,
  NexumPluginModelChunk,
  NexumPluginModelInput,
  NexumPluginModelPort,
  NexumPluginServices,
  NexumPluginTool,
  NexumPluginRuntime,
  NexumPluginRuntimeDiagnostic,
  NexumPluginRuntimeDiagnosticCode,
  NexumPluginRuntimeOptions,
} from "./plugin-runtime.ts"
export { createNexumLocalFunctionRegistry } from "./local-functions.ts"
export type { NexumLocalFunctionRegistry, NexumLocalFunctionSource } from "./local-functions.ts"
export { createNexumResourceSpacePort } from "./resource-space.ts"
export type { NexumResourceSpaceOptions } from "./resource-space.ts"
export type { FilePersistenceOptions } from "@nexum/persistence-file"
export type { NexumPersistence } from "@nexum/persistence"
export type { NexumSkillToolProvider } from "@nexum/core"
export { createNexumToolRegistry } from "./local-tools.ts"
export type { NexumBuiltinToolName, NexumToolRegistry, NexumToolRegistryOptions, NexumToolSource } from "./local-tools.ts"
export { createNexumConfiguredCodingLoop } from "./configured-loop.ts"
export { createNexumConfiguredAttachmentInterpreter } from "./configured-loop.ts"
export { createNexumSessionTitleGenerator } from "./session-title.ts"
export { createNexumSubagentRuntime } from "./subagent-runtime.ts"
export type { NexumSubagentRuntimeOptions } from "./subagent-runtime.ts"
export {
  createNexumOrchestrationExecutor,
  NexumOrchestrationExecutorError,
} from "./orchestration-executor.ts"
export type {
  NexumOrchestrationCoordinatorPort,
  NexumOrchestrationDelegationStatus,
  NexumOrchestrationExecution,
  NexumOrchestrationExecutionState,
  NexumOrchestrationExecutor,
  NexumOrchestrationExecutorErrorCode,
  NexumOrchestrationExecutorOptions,
} from "./orchestration-executor.ts"
export { toNexumTaskProgress } from "./task-progress.ts"
export {
  createNexumApplicationModelCatalog,
  createNexumApplicationModelDigest,
  createNexumApplicationModelRuntime,
  createNexumApplicationModelSnapshot,
  NexumApplicationModelPoolError,
} from "./model-pools.ts"
export type {
  NexumApplicationModel,
  NexumApplicationModelCatalog,
  NexumApplicationModelCatalogInput,
  NexumApplicationModelPoolErrorCode,
  NexumApplicationModelRole,
} from "./model-pools.ts"
export { createNexumEventHub, NexumEventStoreError } from "@nexum/persistence"
export type { NexumEventHub, NexumEventHubOptions, NexumEventSubscriptionOptions } from "@nexum/persistence"

export type { PostgresPersistenceOptions } from "@nexum/persistence-postgres"
export type NexumRuntimeStorageOptions = FilePersistenceOptions & SqlitePersistenceOptions & PostgresPersistenceOptions

export interface NexumRuntimeOptions extends NexumRuntimeStorageOptions {
  readonly defaultAgentMode?: NexumAgentMode
  /** 新建 Runtime 且没有已保存 locale 时使用的初始语言。 */
  readonly locale?: NexumLocale
  readonly localeStore?: NexumLocaleStore
  readonly modelTimeoutMs?: number
  /** Plugin 需求分析的总最大毫秒数；与模型流空闲超时分开，避免持续 reasoning 无限阻塞主流程。 */
  readonly pluginModelMaxDurationMs?: number
  readonly firstTokenTimeoutMs?: number
  readonly cancelSettleTimeoutMs?: number
  readonly runTimeoutMs?: number
  readonly toolTimeoutMs?: number
  readonly shellTimeoutMs?: number
  readonly shellIdleTimeoutMs?: number
  readonly shellMaxExecutionMs?: number
  readonly shellCleanupTimeoutMs?: number
  readonly model?: ModelPort
  readonly sessionTitleGenerator?: NexumSessionTitleGenerator
  readonly attachmentInterpreter?: NexumAttachmentInterpreter
  readonly attachmentResources?: NexumAttachmentResourcePort
  readonly contextCompaction?: ContextCompactionPort
  readonly requestContextBudget?: number
  readonly toolResultTokenBudget?: number
  readonly singleToolResultTokenLimit?: number
  readonly compactionThreshold?: number
  readonly compactionKeepRecent?: number
  readonly modelConfig?: NexumModelConfigStore
  readonly modelPools?: NexumApplicationModelCatalogInput
  readonly modelProtocolRegistry?: NexumModelProtocolRegistry
  readonly modelAdapterRegistry?: NexumModelAdapterRegistry
  readonly modelSnapshotPort?: NexumModelSnapshotPort
  readonly rolePrompt?: NexumRolePromptStore
  readonly sessions?: NexumSessionService
  readonly sessionStore?: SessionStore
  readonly messageStore?: MessageStore
  readonly executionStore?: NexumExecutionStore
  readonly executionJournal?: NexumExecutionJournalStore
  readonly goalStore?: NexumGoalStore
  readonly goalVerifier?: NexumGoalVerifier
  readonly capabilityManifestStore?: NexumCapabilityManifestStore
  readonly promptQueueStore?: NexumPromptQueueStore
  readonly subagentStore?: NexumSubagentStore
  readonly subagentWorkspaceManager?: NexumSubagentWorkspaceManager
  readonly interactionStore?: NexumInteractionStore
  readonly eventHub?: NexumEventHub
  readonly notificationStore?: NexumNotificationStore
  readonly notificationService?: NexumNotificationService
  readonly permissionBroker?: NexumPermissionBroker
  readonly permissionPolicyStore?: NexumPermissionPolicyStore
  readonly questionPort?: NexumQuestionPort
  readonly modelProbe?: NexumModelProbePort
  readonly providerCatalog?: NexumProviderCatalogPort
  readonly skillRegistry?: NexumSkillRegistry
  readonly skillInvocation?: NexumSkillInvocationPort
  readonly skillToolProviders?: readonly NexumSkillToolProvider[]
  readonly sessionToolRuntime?: NexumSessionToolRuntime
  readonly toolResolvers?: readonly NexumToolResolver[]
  readonly browser?: NexumApplicationBrowserRuntimeOptions
  readonly browserPassthrough?: NexumBrowserPassthroughOptions
  readonly sessionSkillRuntime?: NexumSessionSkillRuntime
  readonly host?: HostPort
  /** 工作空间与会话文件存储空间的分类门禁；缺省使用 Application 实现。 */
  readonly resourceSpace?: NexumResourceSpacePort
  readonly sandbox?: NexumSandboxOptions
  readonly memory?: MemoryPort
  readonly mcp?: McpPort
  readonly mcpOAuth?: McpOAuthControlPort
  readonly mcpConfigStore?: McpServerConfigStore
  readonly mcpCredentialStore?: McpCredentialStore
  readonly mcpConnector?: McpConnector
  readonly mcpRuntime?: NexumMcpRuntime
  readonly mcpProviderResolver?: NexumMcpProviderResolver
  readonly mcpServers?: readonly McpServerConfig[]
  readonly mcpReady?: Promise<void>
  readonly localFunctions?: readonly NexumLocalFunctionProvider[]
  readonly skillRoot?: string
  readonly builtins?: readonly NexumBuiltinSkillInput[]
  readonly pluginRoots?: readonly string[]
  readonly pluginRegistry?: NexumApplicationPluginRegistry
  readonly pluginRuntime?: NexumPluginRuntime
  readonly pluginInvocation?: NexumPluginInvocationPort
  readonly loopHooks?: NexumLoopHookPort
  readonly automaticLoopPluginIDs?: readonly string[]
  readonly codingLoop?: NexumCodingLoop
  readonly subagentCoordinator?: NexumSubagentCoordinator
  readonly orchestrationExecutor?: NexumOrchestrationExecutor
  readonly orchestrationStore?: NexumOrchestrationStore
  /** Runtime 接受结构化编排计划前的宿主授权策略。 */
  readonly orchestrationAuthorize?: (plan: NexumOrchestrationPlan) => Promise<void>
  /** 编排 watchdog 的恢复扫描间隔；默认 30 秒。 */
  readonly orchestrationRecoverySweepIntervalMs?: number
  /** child Dispatch lease；只判断丢失，不中断仍存在的 child。 */
  readonly orchestrationDispatchLeaseMs?: number
  /** child Dispatch 最大恢复次数。 */
  readonly orchestrationMaxDispatchAttempts?: number
  readonly agentRegistry?: NexumAgentRegistry
  readonly agentAdapters?: readonly NexumAgentAdapter[]
  readonly agentCoordinator?: NexumAgentCoordinator
  readonly agentExecutor?: NexumAgentExecutor
  readonly maxSubagentDepth?: number
  readonly maxSubagentConcurrentChildren?: number
  readonly maxSubagentRecoveryAttempts?: number
  readonly subagentResponseWindowMs?: number
  readonly subagentMaxMissedAttempts?: number
  readonly capabilities?: readonly NexumCapability[]
  readonly persistence?: NexumPersistence
  readonly skillRegistrationStore?: NexumSkillRegistrationStore
  readonly skillMetadataStore?: NexumSkillMetadataStore
  readonly web?: NexumWebBindingRegistry | NexumWebBindingRegistryOptions
}

/** Application 层的 MCP 注册适配器，统一 Global 持久化和 Session 临时生命周期。 */
export interface NexumMcpRuntime {
  readonly registerGlobal: (config: McpServerConfig) => Promise<McpServer>
  readonly registerSession: (sessionID: string, config: McpServerConfig) => Promise<McpServer>
  readonly connect?: (serverID: string, scope: McpServerScope | undefined) => Promise<McpServer>
  readonly setDisabled: (serverID: string, scope: McpServerScope | undefined, disabled: boolean) => Promise<McpServer>
  readonly credentialStatus?: (serverID: string, scope: McpServerScope | undefined) => Promise<McpCredentialStatus>
  readonly remove?: (serverID: string, scope: McpServerScope | undefined) => Promise<void>
  readonly removeSession: (sessionID: string) => Promise<void>
}

export interface NexumDefaultRuntime extends NexumRuntime {
  readonly modelConfig: NexumModelConfigStore
  readonly modelPools?: NexumApplicationModelCatalog
  readonly sessionTitleGenerator: NexumSessionTitleGenerator
  readonly rolePrompt: NexumRolePromptStore
  readonly sessionService: NexumSessionService
  readonly eventHub: NexumEventHub
  readonly notificationService: NexumNotificationService
  readonly notificationStore: NexumNotificationStore
  readonly messageStore: MessageStore
  readonly interactionStore?: NexumInteractionStore
  readonly skillRegistry: NexumSkillRegistry
  readonly skillInvocation: NexumSkillInvocationPort
  readonly pluginRegistry: NexumApplicationPluginRegistry
  readonly pluginRuntime: NexumPluginRuntime
  readonly pluginInvocation: NexumPluginInvocationPort
  readonly permissionBroker: NexumPermissionBroker
  readonly questionPort: NexumQuestionPort
  readonly modelProbe: NexumModelProbePort
  readonly providerCatalog: NexumProviderCatalogPort
  readonly codingLoop: NexumCodingLoop
  readonly executionStore: NexumExecutionStore
  readonly executionJournal: NexumExecutionJournalStore
  readonly goalStore: NexumGoalStore
  readonly capabilityManifestStore: NexumCapabilityManifestStore
  readonly promptQueueStore: NexumPromptQueueStore
  readonly localFunctions: NexumLocalFunctionRegistry
  readonly sessionToolRuntime: NexumSessionToolRuntime
  readonly registerToolResolver: NexumSessionToolRuntime["registerToolResolver"]
  readonly browserRuntime?: NexumApplicationBrowserRuntime
  readonly sessionSkillRuntime: NexumSessionSkillRuntime
  readonly mcpReady?: Promise<void>
  readonly mcpConfigStore?: McpServerConfigStore
  readonly mcpRuntime?: NexumMcpRuntime
  readonly persistence: NexumPersistence
  readonly modelSnapshotPort: NexumModelSnapshotPort
  readonly modelAdapterRegistry: NexumModelAdapterRegistry
  readonly subagentCoordinator: NexumSubagentCoordinator
  readonly orchestrationExecutor: NexumOrchestrationExecutor
  readonly orchestrationRecovery: Promise<readonly NexumOrchestrationExecution[]>
  readonly agentRegistry: NexumAgentRegistry
  readonly agentCoordinator: NexumAgentCoordinator
  readonly agentExecutor: NexumAgentExecutor
  readonly subagentRecovery: Promise<readonly NexumSubagentEntry[]>
  readonly web?: NexumWebBindingRegistry
  readonly createSession: (input: NexumSessionCreateInput & { readonly web?: NexumWebBinding }) => Promise<Awaited<ReturnType<NexumSessionService["create"]>>>
  readonly bindWeb: (sessionID: string, binding: NexumWebBinding) => Promise<void>
  readonly clearWeb: (sessionID: string) => void
}

const MCP_OAUTH_REDIRECT_URL = "http://127.0.0.1/oauth/callback"
const DEFAULT_MODEL_IDLE_TIMEOUT_MS = 120_000

export function createEmbeddedRuntime(options: NexumRuntimeOptions = {}): NexumDefaultRuntime {
  // 目标模式可以在超时后自动恢复，但不能把没有任何模型增量的请求无限显示为“思考中”。
  // 工具执行仍由独立的 tool/run timeout 控制，因此不会限制 20 分钟或 2 小时的长工具任务。
  const effectiveModelTimeoutMs = options.modelTimeoutMs ?? DEFAULT_MODEL_IDLE_TIMEOUT_MS
  const web = options.web
    ? isNexumWebBindingRegistry(options.web)
      ? options.web
      : createNexumWebBindingRegistry(options.web)
    : undefined
  const webCatalogs = new Map<string, ReadonlySet<string>>()
  const persistence = options.persistence ?? createMemoryPersistence({ locale: options.locale })
  const localeStore: NexumLocaleStore = options.localeStore ?? persistence.localeStore
  const executionStore = options.executionStore ?? persistence.executionStore
  const executionJournal = options.executionJournal ?? persistence.executionJournal ?? createInMemoryExecutionJournalStore()
  const goalStore = options.goalStore ?? persistence.goalStore ?? createInMemoryGoalStore()
  const capabilityManifestStore = options.capabilityManifestStore ?? persistence.capabilityManifestStore ?? createInMemoryCapabilityManifestStore()
  const promptQueueStore = options.promptQueueStore ?? persistence.promptQueueStore ?? createInMemoryPromptQueueStore()
  let cleanupSessionArtifacts: ((sessionID: string, ownedSkills?: readonly { readonly id: string }[]) => Promise<void>) | undefined
  const rawSessions = options.sessions ?? createNexumSessionService({
    store: options.sessionStore ?? persistence.sessionStore,
    executionStore,
    ...(options.defaultAgentMode ? { defaultAgentMode: options.defaultAgentMode } : {}),
    localeStore,
    directoryValidator: createLocalDirectoryValidator(),
    ...(persistence.atomicDelete ? { atomicDelete: persistence.atomicDelete } : {}),
  })
  const modelConfig = options.modelConfig ?? persistence.modelConfig
  const modelPools = options.modelPools ? createNexumApplicationModelCatalog(options.modelPools) : undefined
  const modelRuntime = modelPools ? createNexumApplicationModelRuntime(modelPools) : undefined
  const defaultModelBindings = modelPools ? createDefaultModelBindings(modelPools) : undefined
  const modelProtocolRegistry = options.modelProtocolRegistry ?? createNexumIntegrationProtocolRegistry()
  const modelAdapterRegistry = options.modelAdapterRegistry ?? createNexumIntegrationAdapterRegistry({ protocolRegistry: modelProtocolRegistry })
  const modelSnapshotPort = options.modelSnapshotPort ?? createNexumModelSnapshotPort(modelConfig, modelAdapterRegistry)
  const rolePrompt = options.rolePrompt ?? (options.rolePromptFile
    ? createFileRolePromptStore({ filePath: options.rolePromptFile })
    : persistence.rolePrompt)
  const messageStore = options.messageStore ?? persistence.messageStore
  const interactionStore = options.interactionStore ?? persistence.interactionStore
  const notificationStore = options.notificationStore ?? persistence.notificationStore ?? createInMemoryNotificationStore()
  const notificationService = options.notificationService ?? createNexumNotificationService({ store: notificationStore })
  const rawEventHub = options.eventHub ?? persistence.eventHub
  const eventHub = createNotificationAwareEventHub(rawEventHub, notificationService)
  const permissionPolicyStore = options.permissionPolicyStore ?? (options.permissionPolicyFile
    ? createFilePermissionPolicyStore({ filePath: options.permissionPolicyFile })
    : persistence.permissionPolicyStore)
  const permission = options.permissionBroker ?? createNexumPermissionBroker({
    ...(interactionStore ? { interactionStore } : {}),
    policyStore: permissionPolicyStore,
    isGoalMode: async (sessionID) => (await rawSessions.get(sessionID))?.goalMode === true,
  })
  const question = options.questionPort ?? createNexumQuestionPort({
    ...(interactionStore ? { interactionStore } : {}),
    isGoalMode: async (sessionID) => (await rawSessions.get(sessionID))?.goalMode === true,
  })
  const sessions: NexumSessionService = {
    ...rawSessions,
    setGoalMode: async (sessionID, enabled) => {
      const session = await rawSessions.setGoalMode(sessionID, enabled)
      if (!enabled) return session
      await Promise.all([
        permission.activateGoalMode?.(sessionID),
        question.activateGoalMode?.(sessionID),
      ])
      return session
    },
    delete: async (sessionID, beforeDelete) => {
      const ownedSkills = await skillsForSession(sessionID)
      await rawSessions.delete(sessionID, beforeDelete)
      await cleanupSessionArtifacts?.(sessionID, ownedSkills)
      await options.mcpRuntime?.removeSession(sessionID)
      web?.clearSession(sessionID)
      webCatalogs.delete(sessionID)
    },
  }
  const skills = options.skillRegistry ?? createNexumSkillRegistry({
    builtins: options.builtins,
    ...(options.skillRegistrationStore
      ? { registrationStore: options.skillRegistrationStore }
      : options.skillRegistryFile
        ? { filePath: options.skillRegistryFile }
        : { registrationStore: persistence.skillRegistrationStore }),
    ...(options.skillMetadataStore ? { metadataStore: options.skillMetadataStore } : { metadataStore: persistence.skillMetadataStore }),
    skillRoot: options.skillRoot,
  })
  const plugins = options.pluginRegistry ?? createNexumPluginRegistry({ roots: options.pluginRoots ?? [] })
  let runtimeModel: ModelPort | undefined
  const pluginRuntime = options.pluginRuntime ?? createNexumPluginRuntime({
    registry: plugins,
    permission,
    automaticLoopPluginIDs: options.automaticLoopPluginIDs,
    events: eventHub,
    model: async (sessionID, pluginID = "unknown") => {
      if (!runtimeModel) throw new Error("Plugin 模型服务尚未初始化")
      return createNexumPluginModelPort({
        model: runtimeModel,
        pluginID,
        sessionID,
        sessions,
        events: eventHub,
        timeoutMs: effectiveModelTimeoutMs,
        maxDurationMs: options.pluginModelMaxDurationMs ?? 60_000,
      })
    },
  })
  const pluginInvocation = options.pluginInvocation ?? createNexumPluginInvocationPort({
    registry: plugins,
    activation: pluginRuntime,
  })
  const dispatchPluginEvent = async (event: RuntimeEvent): Promise<void> => {
    const session = await sessions.get(event.sessionID)
    await pluginRuntime.dispatch({
      eventID: event.eventID,
      eventType: event.type,
      sessionID: event.sessionID,
      ...(event.runID ? { runID: event.runID } : {}),
      ...(event.requestId ? { requestId: event.requestId } : {}),
      ...(event.traceId ? { traceId: event.traceId } : {}),
      ...(event.workflowId ? { workflowId: event.workflowId } : {}),
      ...(event.occurredAt ? { occurredAt: event.occurredAt } : {}),
      extensionContext: session?.extensionContext ?? {},
      ...(event.data ? { data: event.data } : {}),
    })
  }
  const pluginEvents: EventSink = {
    ...eventHub,
    publish: async (event) => {
      await eventHub.publish(event)
      await dispatchPluginEvent(event)
    },
    append: async (event) => {
      const committed = await eventHub.append(event)
      await dispatchPluginEvent(committed)
      return committed
    },
  }
  const selectionPassthrough = options.browser?.selection?.mode === "passthrough"
    ? { serverID: options.browser.selection.serverID, ...(options.browser.selection.scope ? { scope: options.browser.selection.scope } : {}) }
    : undefined
  const browserPassthrough = options.browser?.passthrough ?? options.browserPassthrough ?? selectionPassthrough
  const browserPassthroughOnly = browserPassthrough !== undefined || options.browser?.adapterSelection?.mode === "passthrough"
  const normalizedSelection = options.browser?.selection?.mode === "normalized"
    ? options.browser.selection
    : options.browser?.adapterSelection?.mode === "normalized"
      ? options.browser.adapterSelection
      : undefined
  if (browserPassthroughOnly && !browserPassthrough) throw new NexumBrowserError("browser_invalid_request", "Browser Passthrough 需要指定 MCP Server")
  const browserRuntime = options.browser && !browserPassthroughOnly
    ? createNexumApplicationBrowserRuntime({
        ...options.browser,
        events: options.browser.events ?? createNexumBrowserRuntimeEventSink(pluginEvents),
      })
    : undefined
  const browserTools: NexumBrowserToolRuntime | undefined = browserRuntime
    ? createNexumBrowserToolRuntime({
        controller: browserRuntime.controller,
        sessions,
        backend: browserRuntime.backend.descriptor.backend,
        capabilities: browserRuntime.capabilities,
      })
    : undefined
  let subagentLoop: NexumCodingLoop | undefined
  let forkSessionMetadata: ((sourceSessionID: string, targetSessionID: string) => Promise<void>) | undefined
  const subagentCoordinator = options.subagentCoordinator ?? createNexumSubagentRuntime({
    store: options.subagentStore ?? persistence.subagentStore,
    sessions,
    messageStore,
    events: pluginEvents,
    permission,
    codingLoop: () => {
      if (!subagentLoop) throw new Error("子代理 Coding Loop 尚未完成初始化")
      return subagentLoop
    },
    maxDepth: options.maxSubagentDepth,
    maxConcurrentChildren: options.maxSubagentConcurrentChildren,
    maxRecoveryAttempts: options.maxSubagentRecoveryAttempts,
    responseWindowMs: options.subagentResponseWindowMs,
    maxMissedAttempts: options.subagentMaxMissedAttempts,
    workspaceManager: options.subagentWorkspaceManager ?? createNexumLocalSubagentWorkspaceManager(),
    forkSession: async (sourceSessionID, targetSessionID) => {
      if (!forkSessionMetadata) throw new Error("Session Skill/Tool Runtime 尚未初始化")
      await forkSessionMetadata(sourceSessionID, targetSessionID)
    },
  })
  const orchestrationExecutor = options.orchestrationExecutor ?? createNexumOrchestrationExecutor({
    coordinator: subagentCoordinator,
    events: pluginEvents,
    maxConcurrentChildren: options.maxSubagentConcurrentChildren,
    ...(options.orchestrationAuthorize ? { authorize: options.orchestrationAuthorize } : {}),
    journal: executionJournal,
    store: options.orchestrationStore ?? persistence.orchestrationStore,
    recoverySweepIntervalMs: options.orchestrationRecoverySweepIntervalMs ?? 30_000,
    dispatchLeaseMs: options.orchestrationDispatchLeaseMs ?? 60_000,
    maxDispatchAttempts: options.orchestrationMaxDispatchAttempts ?? 3,
    onParentResumeRequired: async (message) => subagentCoordinator.flushSettlements(message.parentExecution.sessionID, message.dispatchID),
  })
  const loopHooks: NexumLoopHookPort = {
    run: async (input) => {
      const orchestration = input.phase === "prompt.received"
        ? await readOrchestrationHookContext(orchestrationExecutor, input.sessionID)
        : undefined
      const hookInput = orchestration ? { ...input, orchestration } : input
      const hostResult = await options.loopHooks?.run(input)
      const pluginResult = await pluginRuntime.loopHooks.run(hookInput)
      const result = hostResult || pluginResult
        ? {
            ...pluginResult,
            ...hostResult,
            runtimeMessages: [
              ...(pluginResult?.runtimeMessages ?? []),
              ...(hostResult?.runtimeMessages ?? []),
            ],
          }
        : undefined
      if (!result?.orchestrationPlan) return result
      if (orchestration?.active && orchestration.planID !== result.orchestrationPlan.planID) {
        return { ...result, orchestrationPlan: undefined }
      }
      if (!input.executionID || result.orchestrationPlan.parentExecution.sessionID !== input.sessionID || result.orchestrationPlan.parentExecution.executionID !== input.executionID) {
        throw new NexumOrchestrationExecutorError("invalid_plan", "编排计划不属于当前 Session 执行")
      }
      try {
        await orchestrationExecutor.submit(result.orchestrationPlan)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await publishOrchestrationFailure(eventHub, input, result.orchestrationPlan.planID, message)
        throw error
      }
      return result
    },
  }
  const agentRegistry = options.agentRegistry ?? createNexumAgentRegistry({
    adapters: [
      createNexumLocalForkAdapter({ coordinator: subagentCoordinator }),
      ...(options.agentAdapters ?? []),
    ],
  })
  const agentCoordinator = options.agentCoordinator ?? createNexumAgentCoordinator()
  const agentExecutor = options.agentExecutor ?? createNexumAgentExecutor({
    registry: agentRegistry,
    coordinator: agentCoordinator,
    events: pluginEvents,
  })
  const sessionSkillRuntime = options.sessionSkillRuntime ?? createNexumSessionSkillRuntime({
    registry: skills,
    store: persistence.sessionSkillBindingStore,
    permission,
  })
  cleanupSessionArtifacts = async (sessionID: string, ownedSkills) => {
    const skillsToRemove = ownedSkills ?? await skillsForSession(sessionID)
    await skillsToRemove.reduce(async (pending, skill) => {
      await pending
      await sessionSkillRuntime.disable(sessionID, skill.id)
      await skills.removeFor?.({ namespace: "session", sessionID }, skill.id)
    }, Promise.resolve())
    await browserRuntime?.closeOwnerSession(sessionID)
    await persistence.sessionSkillBindingStore.delete(sessionID)
    await persistence.sessionToolBindingStore.delete(sessionID)
    await persistence.skillMetadataStore.deleteSession(sessionID)
    await orchestrationExecutor.deleteSession(sessionID)
  }
  const sessionService: NexumSessionService = sessions
  const skillInvocation = createNexumSessionSkillInvocationPort({
    invocation: options.skillInvocation ?? createNexumSkillInvocationPort({ registry: skills, permission }),
    sessionSkills: sessionSkillRuntime,
  })
  const localFunctions = createNexumLocalFunctionRegistry(options.localFunctions ?? [])
  const host = options.host ?? createLocalHostAdapter({
    timeoutMs: options.shellTimeoutMs,
    idleTimeoutMs: options.shellIdleTimeoutMs,
    maxExecutionMs: options.shellMaxExecutionMs,
    cleanupTimeoutMs: options.shellCleanupTimeoutMs,
  })
  const resourceSpace = options.resourceSpace ?? createNexumResourceSpacePort({ sessions })
  const mcp = options.browser?.mcp ?? options.mcp
  const tools = createNexumToolRegistry({
    sessions,
    host,
    sandbox: options.sandbox,
    shellTimeoutMs: options.shellTimeoutMs ?? options.toolTimeoutMs,
    shellIdleTimeoutMs: options.shellIdleTimeoutMs,
    shellMaxExecutionMs: options.shellMaxExecutionMs,
    shellCleanupTimeoutMs: options.shellCleanupTimeoutMs,
    skillRegistry: skills,
    sessionSkillRuntime,
    localFunctions,
    subagent: subagentCoordinator,
    ...(mcp ? { mcp } : {}),
    ...(options.mcpRuntime ? { mcpRuntime: options.mcpRuntime } : {}),
    ...(browserPassthrough ? { mcpPassthrough: browserPassthrough } : {}),
    ...(normalizedSelection?.serverID
      ? { mcpExcluded: { serverID: normalizedSelection.serverID, ...(normalizedSelection.scope ? { scope: normalizedSelection.scope } : {}) } }
      : {}),
    mcpProviderResolver: options.mcpProviderResolver ?? createNexumMcpProviderResolver(),
    pluginRuntime,
    ...(browserTools ? { browser: browserTools } : {}),
    ...(options.attachmentResources ? { attachmentResources: options.attachmentResources } : {}),
  })
  const sessionToolRuntime = options.sessionToolRuntime ?? createNexumSessionToolRuntime({
    registry: skills,
    store: persistence.sessionToolBindingStore,
    sessionSkills: persistence.sessionSkillBindingStore,
    providers: options.skillToolProviders,
    globalTool: tools.port,
    events: pluginEvents,
    toolResolvers: options.toolResolvers,
  })
  forkSessionMetadata = async (sourceSessionID: string, targetSessionID: string) => {
    try {
      await sessionSkillRuntime.fork(sourceSessionID, targetSessionID)
      await sessionToolRuntime.fork(sourceSessionID, targetSessionID)
    } catch (error) {
      if (cleanupSessionArtifacts) await cleanupSessionArtifacts(targetSessionID).catch(() => {})
      throw error
    }
  }
  const sessionToolPort: ToolPort = web
    ? {
        execute: async (request) => webCatalogs.get(request.sessionID)?.has(request.toolName)
          ? web.port.execute(request)
          : sessionToolRuntime.port.execute(request),
      }
    : sessionToolRuntime.port
  const sessionToolCatalog: NexumToolCatalogResolver = {
    resolve: async (input) => {
      const sessionCatalog = await sessionToolRuntime.resolveCatalog({
        ...input,
        globalDefinitions: await tools.definitionsFor(input.sessionID),
      })
      const webDefinitions = web?.definitionsFor(input.sessionID, input.catalog) ?? []
      if (web) webCatalogs.set(input.sessionID, new Set(webDefinitions.map((definition) => definition.name)))
      return [
        ...sessionCatalog.definitions,
        ...webDefinitions,
      ]
    },
  }
  const memory = options.memory ?? persistence.memory
  const loopOptions = {
    tool: sessionToolPort,
    permission,
    resourceSpace,
    sessions,
    events: pluginEvents,
    messageStore,
    executionStore,
    executionJournal,
    goalStore,
    ...(options.goalVerifier ? { goalVerifier: options.goalVerifier } : {}),
    capabilityManifestStore,
    promptQueue: promptQueueStore,
    isRecoveryAllowed: (sessionID: string) => isSessionRecoveryAllowed(sessionID, sessions, persistence.subagentStore),
    tools: tools.definitions,
    toolCatalog: sessionToolCatalog,
    loopHooks,
    question,
    skills: skillInvocation,
    plugins: pluginInvocation,
    rolePrompt,
    ...(modelPools ? {} : { modelSnapshotPort }),
    ...(modelRuntime ? { modelRuntime } : {}),
    ...(options.attachmentInterpreter ? { attachmentInterpreter: options.attachmentInterpreter } : {}),
    modelTimeoutMs: effectiveModelTimeoutMs,
    firstTokenTimeoutMs: options.firstTokenTimeoutMs,
    cancelSettleTimeoutMs: options.cancelSettleTimeoutMs,
    runTimeoutMs: options.runTimeoutMs,
    toolTimeoutMs: options.toolTimeoutMs,
    shouldDeferRunTimeout: (sessionID: string) => subagentCoordinator.isOrchestrating(sessionID),
    shouldDeferTerminal: async (sessionID: string, executionID?: string) => {
      const session = await sessions.get(sessionID)
      if (session?.goalMode !== true) return false
      return (await subagentCoordinator.isOrchestrating(sessionID, executionID)) || await orchestrationExecutor.hasPending(sessionID)
    },
    isLongRunningTool: (request: ToolRequest) => request.toolName === "subagent_collect",
    beforeTerminal: async (input: { readonly sessionID: string; readonly reason: NexumCodingLoopTerminalReason }) => {
      // A completed execution only releases the model call; child settlement may still wake the parent.
      if (input.reason === "completed") return
      if (input.reason === "timeout") return
      if (input.reason !== "cancelled" && (await sessions.get(input.sessionID))?.goalMode === true) return
      await subagentCoordinator.closeChildren(input.sessionID, parentTerminalReason(input.reason))
    },
    ...(options.contextCompaction ? { contextCompaction: options.contextCompaction } : {}),
    ...(options.requestContextBudget !== undefined ? { requestContextBudget: options.requestContextBudget } : {}),
    ...(options.toolResultTokenBudget !== undefined ? { toolResultTokenBudget: options.toolResultTokenBudget } : {}),
    ...(options.singleToolResultTokenLimit !== undefined ? { singleToolResultTokenLimit: options.singleToolResultTokenLimit } : {}),
    ...(options.compactionThreshold !== undefined ? { compactionThreshold: options.compactionThreshold } : {}),
    ...(options.compactionKeepRecent !== undefined ? { compactionKeepRecent: options.compactionKeepRecent } : {}),
  }
  const model = options.model ?? createNexumConfiguredModelPort({ config: modelConfig, registry: modelProtocolRegistry, adapterRegistry: modelAdapterRegistry })
  runtimeModel = model
  const sessionTitleGenerator = options.sessionTitleGenerator ?? createNexumSessionTitleGenerator({ model, timeoutMs: effectiveModelTimeoutMs })
  const attachmentInterpreter = options.attachmentInterpreter ?? (modelPools
    ? undefined
    : createNexumConfiguredAttachmentInterpreter(modelConfig, modelProtocolRegistry, modelAdapterRegistry, sessions))
  const modelProbe = options.modelProbe ?? createNexumModelProbePort({ model })
  const providerCatalog = options.providerCatalog ?? createNexumOfficialProviderCatalog({ config: modelConfig })
  const loop = options.codingLoop ??
    (options.model
      ? createNexumCodingLoop({ ...loopOptions, model: options.model, ...(attachmentInterpreter ? { attachmentInterpreter } : {}) })
      : createNexumConfiguredCodingLoop({
          ...loopOptions,
          modelConfig,
          modelProtocolRegistry,
          modelAdapterRegistry,
          ...(attachmentInterpreter ? { attachmentInterpreter } : {}),
        }))
  const mcpReady = mcp
    ? options.mcpReady
      ? options.mcpReady.then(() => tools.refresh())
      : tools.ready
    : undefined
  const runtimeLoop = mcpReady ? withMcpReady(loop, mcpReady) : loop
  const coordinatedLoop = withSubagentDrain(
    runtimeLoop,
    subagentCoordinator,
    async (sessionID) => (await subagentCoordinator.isOrchestrating(sessionID)) || await orchestrationExecutor.hasPending(sessionID),
    async (sessionID) => (await sessions.get(sessionID))?.goalMode === true,
  )
  subagentLoop = coordinatedLoop
  const subagentRecovery = Promise.resolve()
    .then(() => subagentCoordinator.recover())
    .catch(() => [] as readonly NexumSubagentEntry[])
  const orchestrationRecovery = subagentRecovery.then(() => orchestrationExecutor.recover())
  const baseRuntime = createNexumRuntime({
    sessions,
    loop: coordinatedLoop,
    events: eventHub,
    host,
    memory,
    localeStore,
    ...(mcp ? { mcp } : {}),
    ...(options.mcpOAuth ? { mcpOAuth: options.mcpOAuth } : {}),
    ...(options.capabilities ? { capabilities: options.capabilities } : {}),
  })
  const closeRuntime = baseRuntime.close
  const runtime = Object.assign(baseRuntime, {
    close: async () => {
      web?.clearAll()
      webCatalogs.clear()
      await orchestrationExecutor.close()
      await browserTools?.close()
      await browserRuntime?.close()
      await Promise.all([pluginRuntime.close(), closeRuntime()])
    },
  })
  const createSession = async (input: NexumSessionCreateInput & { readonly web?: NexumWebBinding }) => {
    if (input.web && !web) throw new NexumWebError("provider_unavailable", "Runtime 未配置 Web 模块")
    const { web: binding, sessionSkills, ...sessionInput } = input
    const hasExplicitModelSelection = sessionInput.modelBindings !== undefined || sessionInput.modelSnapshot !== undefined
    const session = await sessionService.create({
      ...sessionInput,
      ...(!hasExplicitModelSelection && defaultModelBindings ? { modelBindings: defaultModelBindings } : {}),
    })
    try {
      await (sessionSkills ?? []).reduce(async (pending, skill) => {
        await pending
        await sessionSkillRuntime.add(session.sessionID, skill)
      }, Promise.resolve())
    } catch (error) {
      await sessionService.delete(session.sessionID)
      throw error
    }
    if (binding) web?.bindSession(session.sessionID, binding)
    return session
  }

  async function skillsForSession(sessionID: string): Promise<readonly { readonly id: string }[]> {
    return (await skills.listFor?.({ namespace: "session", sessionID }) ?? []).map((skill) => ({ id: skill.id }))
  }
  const bindWeb = async (sessionID: string, binding: NexumWebBinding): Promise<void> => {
    if (!web) throw new NexumWebError("provider_unavailable", "Runtime 未配置 Web 模块")
    if (!(await sessionService.get(sessionID))) throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
    web.bindSession(sessionID, binding)
  }
  const clearWeb = (sessionID: string): void => {
    web?.clearSession(sessionID)
    webCatalogs.delete(sessionID)
  }
  return Object.assign(runtime, {
    modelConfig,
    ...(modelPools ? { modelPools } : {}),
    sessionTitleGenerator,
    rolePrompt,
    sessionService,
    eventHub,
    notificationService,
    notificationStore,
    messageStore,
    interactionStore,
    skillRegistry: skills,
    skillInvocation,
    pluginRegistry: plugins,
    pluginRuntime,
    pluginInvocation,
    permissionBroker: permission,
    questionPort: question,
    modelProbe,
    providerCatalog,
    codingLoop: coordinatedLoop,
    executionStore,
    executionJournal,
    goalStore,
    capabilityManifestStore,
    promptQueueStore,
    localFunctions,
    sessionToolRuntime,
    registerToolResolver: sessionToolRuntime.registerToolResolver,
    ...(browserRuntime ? { browserRuntime } : {}),
    sessionSkillRuntime,
    persistence,
    modelSnapshotPort,
    modelAdapterRegistry,
    ...(mcpReady ? { mcpReady } : {}),
    ...(options.mcpConfigStore ? { mcpConfigStore: options.mcpConfigStore } : {}),
    ...(options.mcpRuntime ? { mcpRuntime: options.mcpRuntime } : {}),
    ...(web ? { web } : {}),
    createSession,
    bindWeb,
    clearWeb,
    subagentCoordinator,
    orchestrationExecutor,
    orchestrationRecovery,
    agentRegistry,
    agentCoordinator,
    agentExecutor,
    subagentRecovery,
  })
}

async function publishOrchestrationFailure(
  events: EventSink,
  input: NexumLoopHookInput,
  planID: string,
  message: string,
): Promise<void> {
  const event = {
    eventID: crypto.randomUUID(),
    runID: input.runID ?? "orchestration",
    sessionID: input.sessionID,
    type: "orchestration.plan.failed",
    occurredAt: new Date().toISOString(),
    data: { planID, errorCode: "submit_failed", message },
  }
  try {
    if (events.append) {
      await events.append(event)
      return
    }
    await events.publish({
      ...event,
      sequence: events.nextSequence ? await events.nextSequence(input.sessionID) : 0,
    })
  } catch {
    return
  }
}

function withMcpReady(loop: NexumCodingLoop, ready: Promise<void>): NexumCodingLoop {
  return {
    ...loop,
    run: async (input) => {
      await ready
      return loop.run(input)
    },
  }
}

function createDefaultModelBindings(catalog: NexumApplicationModelCatalog) {
  const llm = catalog.llm.find((model) => model.modelID === catalog.defaults.llm)
  if (!llm) throw new Error(`LLM 默认模型不存在：${catalog.defaults.llm}`)
  const multimodal = catalog.defaults.multimodal === undefined
    ? undefined
    : catalog.multimodal.find((model) => model.modelID === catalog.defaults.multimodal)
  if (catalog.defaults.multimodal !== undefined && !multimodal) {
    throw new Error(`multimodal 默认模型不存在：${catalog.defaults.multimodal}`)
  }
  return {
    llm: createNexumApplicationModelSnapshot(llm),
    ...(multimodal ? { multimodal: createNexumApplicationModelSnapshot(multimodal) } : {}),
  }
}

function withSubagentDrain(
  loop: NexumCodingLoop,
  coordinator: NexumSubagentCoordinator,
  hasPendingOrchestration: (sessionID: string) => Promise<boolean>,
  isGoalMode: (sessionID: string) => Promise<boolean>,
): NexumCodingLoop {
  const settle = async (sessionID: string, operation: () => Promise<Awaited<ReturnType<NexumCodingLoop["run"]>>>) => {
    coordinator.beginRun?.(sessionID)
    try {
      const result = await operation()
      if (result.status === "completed" || await hasPendingOrchestration(sessionID)) {
        await coordinator.flushSettlements(sessionID)
        return result
      }
      const reason = result.status === "cancelled"
        ? "parent_cancelled"
        : result.status === "failed"
          ? "parent_failed"
          : "parent_completed"
      await coordinator.closeChildren(sessionID, reason)
      return result
    } catch (error) {
      if (error instanceof NexumRunError && error.code === "timeout") throw error
      if (await isGoalMode(sessionID) && await hasPendingOrchestration(sessionID)) throw error
      const reason = error instanceof NexumRunError && error.code === "cancelled"
        ? "parent_cancelled"
        : "parent_failed"
      await coordinator.closeChildren(sessionID, reason)
      throw error
    }
  }

  const continueLoop = loop.continue
  const continueStartLoop = loop.continueStart
  return {
    ...loop,
    run: (input) => settle(input.sessionID, () => loop.run(input)),
    ...(continueLoop
      ? { continue: (sessionID: string) => settle(sessionID, () => continueLoop(sessionID)) }
      : {}),
    ...(continueStartLoop
      ? {
          continueStart: async (sessionID: string, context: Parameters<NonNullable<NexumCodingLoop["continueStart"]>>[1]) => {
            const started = await continueStartLoop(sessionID, context)
            if (!started.accepted) return started
            return { ...started, promise: settle(sessionID, () => started.promise) }
          },
        }
      : {}),
    cancel: async (sessionID) => {
      const result = await loop.cancel(sessionID)
      if (result.status === "cancelled") await coordinator.closeChildren(sessionID, "parent_cancelled")
      return result
    },
  }
}

/**
 * 读取父 Session 当前唯一活动编排计划的摘要，供 Loop Hook 防重复提交。
 *
 * @param executor - 持久化编排执行器
 * @param sessionID - 父 Session 标识
 * @returns 活动计划摘要；没有活动计划时返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-21
 */
async function readOrchestrationHookContext(
  executor: NexumOrchestrationExecutor,
  sessionID: string,
): Promise<NexumLoopHookOrchestrationContext | undefined> {
  const execution = (await executor.list(sessionID)).find((item) => !["completed", "failed", "cancelled"].includes(item.state))
  if (!execution) return undefined
  return {
    active: true,
    planID: execution.planID,
    state: execution.state,
    completedDelegations: execution.delegations.filter((item) => item.state === "completed").length,
    totalDelegations: execution.delegations.length,
  }
}

/**
 * 将 Coding Loop 终态原因映射为子代理收敛原因。
 *
 * @param reason - Coding Loop 的终态原因
 * @returns 子代理目录使用的稳定收敛原因
 * @author lvdaxianer@yeah.net
 * @date 2026-12-08
 */
function parentTerminalReason(reason: NexumCodingLoopTerminalReason): NexumSubagentParentTerminalReason {
  if (reason === "completed") return "parent_completed"
  if (reason === "cancelled") return "parent_cancelled"
  if (reason === "timeout") return "parent_timeout"
  return "parent_failed"
}

function isNexumWebBindingRegistry(input: NexumWebBindingRegistry | NexumWebBindingRegistryOptions): input is NexumWebBindingRegistry {
  return "bindSession" in input && typeof input.bindSession === "function"
}

export function createLocalRuntime(options: NexumRuntimeOptions = {}): NexumDefaultRuntime {
  const dataDirectory = options.dataDirectory ?? join(process.cwd(), ".nexum")
  const persistence = options.persistence ?? createFilePersistence({
    dataDirectory,
    locale: options.locale,
    sessionFile: options.sessionFile,
    messageFile: options.messageFile,
    interactionFile: options.interactionFile,
    modelConfigFile: options.modelConfigFile,
    rolePromptFile: options.rolePromptFile,
    skillRegistryFile: options.skillRegistryFile,
    permissionPolicyFile: options.permissionPolicyFile,
    eventFile: options.eventFile,
    memoryFile: options.memoryFile,
    mcpConfigFile: options.mcpConfigFile,
    mcpCredentialFile: options.mcpCredentialFile,
    executionFile: options.executionFile,
    executionJournalFile: options.executionJournalFile,
    promptQueueFile: options.promptQueueFile,
    goalFile: options.goalFile,
    capabilityManifestFile: options.capabilityManifestFile,
    subagentFile: options.subagentFile,
    orchestrationFile: options.orchestrationFile,
    sessionToolBindingFile: options.sessionToolBindingFile,
    localeFile: options.localeFile,
  })
  return createEmbeddedRuntime(withLocalMcpRuntime(options, persistence))
}

export async function createSqliteRuntime(options: NexumRuntimeOptions = {}): Promise<NexumDefaultRuntime> {
  if (options.persistence) return createEmbeddedRuntime(options)
  const persistence = await createSqlitePersistence({
    databasePath: options.databasePath ?? join(options.dataDirectory ?? join(process.cwd(), ".nexum"), "nexum.db"),
    locale: options.locale,
  })
  const runtime = createEmbeddedRuntime(withLocalMcpRuntime(options, persistence))
  const closeRuntime = runtime.close
  return Object.assign(runtime, {
    close: async () => {
      await closeRuntime()
      persistence.close()
    },
  })
}

export async function createPostgresRuntime(options: NexumRuntimeOptions = {}): Promise<NexumDefaultRuntime> {
  if (options.persistence) return createEmbeddedRuntime(options)
  const persistence = await createPostgresPersistence({
    databaseUrl: options.databaseUrl,
    locale: options.locale,
    maxConnections: options.maxConnections,
    connectTimeoutMs: options.connectTimeoutMs,
    queryTimeoutMs: options.queryTimeoutMs,
    transactionTimeoutMs: options.transactionTimeoutMs,
    closeTimeoutMs: options.closeTimeoutMs,
  })
  const runtime = createEmbeddedRuntime(withLocalMcpRuntime(options, persistence))
  const closeRuntime = runtime.close
  return Object.assign(runtime, {
    close: async () => {
      await closeRuntime()
      await persistence.close()
    },
  })
}

function withLocalMcpRuntime(options: NexumRuntimeOptions, persistence: NexumPersistence): NexumRuntimeOptions {
  if (options.mcp) return { ...options, persistence }
  const localMcp = createLocalMcpRuntime({
    ...options,
    persistence,
    mcpConfigStore: options.mcpConfigStore ?? persistence.mcpConfigStore,
    mcpCredentialStore: options.mcpCredentialStore ?? persistence.mcpCredentialStore,
  })
  return {
    ...options,
    persistence,
    mcp: localMcp.mcp,
    mcpOAuth: localMcp.mcpOAuth,
    mcpReady: localMcp.mcpReady,
    mcpConfigStore: localMcp.configStore,
    mcpRuntime: localMcp.mcpRuntime,
  }
}

/** 为 Session 捕获不含凭据的模型配置身份，并在执行前验证其仍然可用。 */
export function createNexumModelSnapshotPort(config: NexumModelConfigStore, adapterRegistry?: NexumModelAdapterRegistry): NexumModelSnapshotPort {
  return {
    async capture(modelID) {
      const definition = modelID
        ? await config.getById(modelID)
        : await config.getDefaultDefinition?.() ?? (await config.list())[0]
      if (!definition) return undefined
      const modelType = definition.modelType ?? (definition.kind === "multimodal" ? "multimodal-generation" : "text-generation")
      const inputModalities = definition.inputModalities ?? (definition.kind === "multimodal" ? ["text", "image"] : ["text"])
      const outputModalities = definition.outputModalities ?? ["text"]
      const preset = findConfiguredPreset(definition, adapterRegistry)
      return {
        modelID: definition.id,
        adapterID: definition.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID,
        presetID: definition.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID,
        protocol: definition.protocol,
        kind: definition.kind,
        modelType,
        inputModalities: [...inputModalities],
        outputModalities: [...outputModalities],
        capabilities: [...definition.capabilities],
        ...((definition.contextWindow ?? preset?.contextWindow) !== undefined ? { contextWindow: definition.contextWindow ?? preset?.contextWindow } : {}),
        ...((definition.maxOutputTokens ?? preset?.maxOutputTokens) !== undefined ? { maxOutputTokens: definition.maxOutputTokens ?? preset?.maxOutputTokens } : {}),
        configDigest: modelConfigDigest(definition),
      }
    },
    async resolve(snapshot) {
      const definition = await config.getById(snapshot.modelID)
      const protocol = snapshot.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL
      const digestMatches = definition !== undefined && (modelConfigDigest(definition) === snapshot.configDigest
        || previousModelConfigDigest(definition) === snapshot.configDigest
        || (snapshot.protocol === undefined && legacyModelConfigDigest(definition) === snapshot.configDigest))
      const identityMatches = definition !== undefined
        && (snapshot.adapterID === undefined || snapshot.adapterID === (definition.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID))
        && (snapshot.presetID === undefined || snapshot.presetID === (definition.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID))
        && (snapshot.modelType === undefined || snapshot.modelType === (definition.modelType ?? (definition.kind === "multimodal" ? "multimodal-generation" : "text-generation")))
      return {
        available: definition !== undefined && definition.protocol === protocol && definition.kind === snapshot.kind && identityMatches && digestMatches,
      }
    },
  }
}

/**
 * 从 Adapter Registry 读取当前配置对应的安全 Preset。
 *
 * @param definition - 当前模型配置
 * @param adapterRegistry - 可选 Adapter Registry
 * @returns 匹配的 Preset 或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function findConfiguredPreset(
  definition: Awaited<ReturnType<NexumModelConfigStore["getById"]>>,
  adapterRegistry: NexumModelAdapterRegistry | undefined,
) {
  const adapterID = definition?.adapterID
  const presetID = definition?.presetID
  if (!adapterRegistry || !adapterID || !presetID || !adapterRegistry.list().includes(adapterID)) return undefined
  return adapterRegistry.resolve(adapterID).presets.find((preset) => preset.id === presetID)
}

function modelConfigDigest(definition: {
  readonly id: string
  readonly adapterID?: string
  readonly presetID?: string
  readonly kind: string
  readonly modelType?: string
  readonly inputModalities?: readonly string[]
  readonly outputModalities?: readonly string[]
  readonly capabilities: readonly string[]
  readonly protocol: string
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
}): string {
  const inputModalities = definition.inputModalities ?? (definition.kind === "multimodal" ? ["text", "image"] : ["text"])
  const outputModalities = definition.outputModalities ?? ["text"]
  return `sha256:${createHash("sha256").update(JSON.stringify({
    id: definition.id,
    adapterID: definition.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID,
    presetID: definition.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID,
    protocol: definition.protocol,
    kind: definition.kind,
    modelType: definition.modelType ?? (definition.kind === "multimodal" ? "multimodal-generation" : "text-generation"),
    inputModalities: [...inputModalities].sort(),
    outputModalities: [...outputModalities].sort(),
    capabilities: [...definition.capabilities].sort(),
    baseUrl: definition.baseUrl,
    model: definition.model,
    contextWindow: definition.contextWindow,
    maxOutputTokens: definition.maxOutputTokens,
  })).digest("hex")}`
}

function previousModelConfigDigest(definition: {
  readonly id: string
  readonly kind: string
  readonly capabilities: readonly string[]
  readonly protocol: string
  readonly baseUrl: string
  readonly model: string
}): string {
  return `sha256:${createHash("sha256").update(JSON.stringify({
    id: definition.id,
    protocol: definition.protocol,
    kind: definition.kind,
    capabilities: [...definition.capabilities].sort(),
    baseUrl: definition.baseUrl,
    model: definition.model,
  })).digest("hex")}`
}

function legacyModelConfigDigest(definition: {
  readonly id: string
  readonly kind: string
  readonly capabilities: readonly string[]
  readonly baseUrl: string
  readonly model: string
}): string {
  return `sha256:${createHash("sha256").update(JSON.stringify({
    id: definition.id,
    kind: definition.kind,
    capabilities: [...definition.capabilities].sort(),
    baseUrl: definition.baseUrl,
    model: definition.model,
  })).digest("hex")}`
}

function createLocalMcpRuntime(options: NexumRuntimeOptions): {
  readonly mcp: McpRegistry
  readonly mcpOAuth: McpOAuthControlPort
  readonly mcpReady: Promise<void>
  readonly configStore: McpServerConfigStore
  readonly mcpRuntime: NexumMcpRuntime
} {
  const configStore = options.mcpConfigStore ?? createFileMcpServerConfigStore({ filePath: options.mcpConfigFile! })
  const credentialStore = options.mcpCredentialStore ?? createFileMcpCredentialStore({ filePath: options.mcpCredentialFile! })
  let mcp: McpRegistry
  let mcpOAuth: McpOAuthControlPort | undefined = options.mcpOAuth
  const connector = options.mcpConnector ?? createMcpSdkConnector({
    oauth: (config) => config.transport === "stdio" ? undefined : createMcpOAuthProvider({
      serverID: config.id,
      serverUrl: config.url,
      ...(config.scope ? { serverScope: config.scope } : {}),
      credentialStore,
      redirectUrl: MCP_OAUTH_REDIRECT_URL,
      onAuthorization: async () => {
        await mcpOAuth?.start({ serverID: config.id, serverUrl: config.url, ...(config.scope ? { serverScope: config.scope } : {}) })
      },
    }),
    onAuthorizationRequired: async (config) => {
      if (config.transport === "stdio") return
      await mcpOAuth?.start({ serverID: config.id, serverUrl: config.url, ...(config.scope ? { serverScope: config.scope } : {}) })
    },
  })
  mcpOAuth ??= createMcpOAuthManager({
    credentialStore,
    onAuthorized: async (serverID, serverScope) => {
      await mcp.connect(serverID, serverScope)
    },
  })
  mcp = createMcpRegistry({ connector })
  const mcpRuntime: NexumMcpRuntime = {
    async registerGlobal(config) {
      const normalized = normalizeMcpServerConfig({ ...config, scope: { kind: "global" } })
      const server = await mcp.register(normalized)
      try {
        await configStore.save(normalized)
      } catch (error) {
        await mcp.remove(normalized.id, normalized.scope)
        throw error
      }
      return server
    },
    registerSession(sessionID, config) {
      return mcp.register({ ...config, scope: { kind: "session", sessionID } })
    },
    connect(serverID, scope) {
      return mcp.connect(serverID, scope)
    },
    async setDisabled(serverID, scope, disabled) {
      const normalizedScope = scope ?? { kind: "global" as const }
      const previous = normalizedScope.kind === "global" ? await configStore.get(serverID) : undefined
      if (normalizedScope.kind === "global" && !previous) throw new McpError("server_not_found", `MCP Server 不存在: ${serverID}`)
      const server = await mcp.setDisabled(serverID, normalizedScope, disabled)
      if (normalizedScope.kind !== "global" || !previous) return server
      try {
        await configStore.save({ ...previous, disabled })
      } catch (error) {
        await mcp.setDisabled(serverID, normalizedScope, !disabled)
        throw error
      }
      return server
    },
    async credentialStatus(serverID, scope) {
      if (!credentialStore.status) return { status: "missing" }
      return credentialStore.status(serverID, scope)
    },
    async remove(serverID, scope) {
      const normalizedScope = scope ?? { kind: "global" as const }
      const previous = normalizedScope.kind === "global" ? await configStore.get(serverID) : undefined
      if (normalizedScope.kind === "global" && !previous) throw new McpError("server_not_found", `MCP Server 不存在: ${serverID}`)
      if (previous) await configStore.remove(serverID)
      try {
        await mcp.remove(serverID, normalizedScope)
      } catch (error) {
        if (previous) await configStore.save(previous)
        throw error
      }
    },
    async removeSession(sessionID) {
      const servers = await mcp.listServers({ sessionID })
      const sessionServers = servers.filter((server) => server.scope?.kind === "session" && server.scope.sessionID === sessionID)
      await Promise.all(sessionServers.map((server) => mcp.remove(server.id, server.scope)))
    },
  }
  return {
    mcp,
    mcpOAuth,
    mcpReady: bootstrapMcpServers(mcp, configStore, options.mcpServers ?? []),
    configStore,
    mcpRuntime,
  }
}

async function bootstrapMcpServers(
  mcp: McpRegistry,
  configStore: McpServerConfigStore,
  initialConfigs: readonly McpServerConfig[],
): Promise<void> {
  try {
    const existing = await configStore.list()
    const storedByID = new Map(existing.map((config) => [canonicalizeMcpServerIdentity(config.id), config]))
    const initial = initialConfigs.map(normalizeMcpServerConfig)
    const initialByID = new Map<string, McpServerConfig>()
    initial.forEach((config) => {
      const identity = canonicalizeMcpServerIdentity(config.id)
      const previous = initialByID.get(identity)
      if (previous && comparableMcpConfig(previous) !== comparableMcpConfig(config)) {
        throw new McpError("server_exists", `MCP Server 配置冲突: ${config.id}`)
      }
      initialByID.set(identity, config)
    })
    initial.forEach((config) => {
      const stored = storedByID.get(canonicalizeMcpServerIdentity(config.id))
      if (stored) {
        if (comparableMcpConfig(stored) !== comparableMcpConfig(config)) {
          throw new McpError("server_exists", `MCP Server 配置冲突: ${config.id}`)
        }
      }
    })
    const missing = [...initialByID.values()].filter((config) => !storedByID.has(canonicalizeMcpServerIdentity(config.id)))
    await missing.reduce((pending, config) => pending.then(() => configStore.save(config)), Promise.resolve())
    await restoreMcpServers(mcp, [...existing, ...missing])
  } catch (error) {
    if (error instanceof McpError && error.code === "runtime_closed") return
    throw error
  }
}

async function restoreMcpServers(mcp: McpRegistry, configs: readonly McpServerConfig[]): Promise<void> {
  try {
    await Promise.all(configs.map((config) => mcp.register(config)))
  } catch (error) {
    if (error instanceof McpError && error.code === "runtime_closed") return
    throw error
  }
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`
  if (!isRecord(value)) return JSON.stringify(value)
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`
}

function comparableMcpConfig(config: McpServerConfig): string {
  const value = {
    ...config,
    id: canonicalizeMcpServerIdentity(config.id),
    name: canonicalizeMcpServerIdentity(config.name),
  } as Record<string, unknown>
  if (value.transport === "http") delete value.transport
  return stableStringify(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

async function isSessionRecoveryAllowed(
  sessionID: string,
  sessions: NexumSessionService,
  subagentStore: NexumSubagentStore,
  visiting = new Set<string>(),
): Promise<boolean> {
  if (visiting.has(sessionID)) return false
  visiting.add(sessionID)
  const session = await sessions.get(sessionID)
  if (!session || session.status === "cancelled" || (session.status === "failed" && session.goalMode !== true)) return false
  const entry = await subagentStore.get(sessionID)
  if (!entry) return true
  if (entry.closedAt || entry.status === "completed" || entry.status === "failed" || entry.status === "cancelled" || entry.status === "inactive") return false
  return isSessionRecoveryAllowed(entry.parentSessionID, sessions, subagentStore, visiting)
}

export const createDefaultRuntime = createLocalRuntime

export type { EventSink }
