import { createPostgresRuntime, createSqliteRuntime } from "@nexum/application"
import {
  createNexumWorkbenchPluginRegistry,
  NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS,
} from "./plugin-config"
import type { ContextCompactionPort } from "@nexum/core"
import { startNexumServer } from "@nexum/server"
import { homedir } from "node:os"
import { resolve } from "node:path"
import { superviseWorkbench } from "./dev-workbench"
import { resolveCompactionThreshold } from "./compaction-config"
import { createTestWorkbenchUiEnvironment, resolveTestWorkbenchApiPort, resolveTestWorkbenchFirstTokenTimeout } from "./dev-config"
import { createTestMcpStdioConfig, parseTestMcpScenario } from "./test-mcp"
import { createNexumTestWebOptions } from "./web-config"
import { createFileAttachmentResourceStore } from "../../nexum-server/src/attachment-resource.ts"
import { createNexumTestAttachmentDataSource, createNexumTestCsvDataSource, createNexumTestDocumentDataSource, createNexumTestFunctionCallingToolGroups, createNexumTestFunctionCallingToolResolvers, installNexumTestFunctionCallingTools } from "./function-calling-tools"

const dataDirectory = process.env.NEXUM_TEST_DATA_DIR ?? resolve(import.meta.dir, "../.nexum-test")
const attachmentResourceStore = createFileAttachmentResourceStore({ root: resolve(dataDirectory, "attachments") })
const attachmentResources = {
  search: (input: Parameters<typeof attachmentResourceStore.search>[0]) => attachmentResourceStore.search(input),
  read: (input: Parameters<typeof attachmentResourceStore.read>[0]) => attachmentResourceStore.read(input),
}
const functionCallingToolSources = {
  attachment: createNexumTestAttachmentDataSource(attachmentResourceStore),
  csv: createNexumTestCsvDataSource(attachmentResourceStore),
  document: createNexumTestDocumentDataSource(attachmentResourceStore),
}
const functionCallingToolGroups = createNexumTestFunctionCallingToolGroups(functionCallingToolSources)
const workbenchDirectory = resolve(import.meta.dir, "..")
const skillRoot = process.env.NEXUM_TEST_SKILL_ROOT ?? homedir()
const API_PORT = resolveTestWorkbenchApiPort(process.env.NEXUM_TEST_API_PORT)
const UI_PORT = 11111
const UI_ORIGINS = [`http://127.0.0.1:${UI_PORT}`, `http://localhost:${UI_PORT}`]
// Workbench 允许复杂需求长时间停留在模型或工具调用中。Core 的默认值专门
// 面向快速失败测试；开发工作台使用更宽的窗口，避免正常的长模型调用被误判为失联。
const subagentResponseWindowMs = readPositiveIntegerEnv("NEXUM_TEST_SUBAGENT_RESPONSE_WINDOW_MS", 60_000)
const subagentMaxMissedAttempts = readPositiveIntegerEnv("NEXUM_TEST_SUBAGENT_MAX_MISSED_ATTEMPTS", 180)
const maxSubagentConcurrentChildren = readPositiveIntegerEnv("NEXUM_TEST_SUBAGENT_MAX_CONCURRENT_CHILDREN", 8)
const testMcpScenario = parseTestMcpScenario(process.env.NEXUM_TEST_MCP_SCENARIO)
const testMcpServers = [createTestMcpStdioConfig({ cwd: workbenchDirectory, scenario: testMcpScenario })]
const compactionThresholdOverride = process.env.NEXUM_TEST_COMPACTION_THRESHOLD
const compactionThreshold = resolveCompactionThreshold(compactionThresholdOverride)
const pluginRegistry = createNexumWorkbenchPluginRegistry([resolve(workbenchDirectory, "plugins")])
const automaticLoopPluginIDs = [...NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS]
const web = createNexumTestWebOptions(process.env.NEXUM_AI_USE)
const configuredModelTimeoutMs = Number(process.env.NEXUM_TEST_MODEL_TIMEOUT_MS ?? 120_000)
const modelTimeoutMs = Number.isFinite(configuredModelTimeoutMs) && configuredModelTimeoutMs >= 0 ? Math.floor(configuredModelTimeoutMs) : 120_000
const pluginModelMaxDurationMs = readPositiveIntegerEnv("NEXUM_TEST_PLUGIN_MODEL_MAX_DURATION_MS", 60_000)
const firstTokenTimeoutMs = resolveTestWorkbenchFirstTokenTimeout(process.env.NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS)
const configuredRequestContextBudget = Number(process.env.NEXUM_MODEL_REQUEST_TOKEN_BUDGET)
const requestContextBudget = Number.isFinite(configuredRequestContextBudget) && configuredRequestContextBudget > 0
  ? Math.floor(configuredRequestContextBudget)
  : undefined
const configuredToolResultTokenBudget = Number(process.env.NEXUM_MODEL_TOOL_RESULT_TOKEN_BUDGET)
const toolResultTokenBudget = Number.isFinite(configuredToolResultTokenBudget) && configuredToolResultTokenBudget > 0
  ? Math.floor(configuredToolResultTokenBudget)
  : undefined
const configuredSingleToolResultTokenLimit = Number(process.env.NEXUM_MODEL_SINGLE_TOOL_RESULT_TOKEN_LIMIT)
const singleToolResultTokenLimit = Number.isFinite(configuredSingleToolResultTokenLimit) && configuredSingleToolResultTokenLimit > 0
  ? Math.floor(configuredSingleToolResultTokenLimit)
  : undefined
const contextCompaction: ContextCompactionPort | undefined = compactionThresholdOverride === undefined || compactionThreshold !== undefined
  ? {
      async compact(input) {
        return {
          summary: `Load-test context compacted ${input.messages.length} messages.`,
          recentMessages: input.messages.slice(-input.keepRecent),
          context: [],
        }
      },
    }
  : undefined
const runtime = process.env.NEXUM_PERSISTENCE === "postgres" || process.env.NEXUM_POSTGRES_URL
  ? await createPostgresRuntime({ databaseUrl: process.env.NEXUM_POSTGRES_URL, attachmentResources, modelTimeoutMs, pluginModelMaxDurationMs, firstTokenTimeoutMs, cancelSettleTimeoutMs: 5_000, contextCompaction, requestContextBudget, toolResultTokenBudget, singleToolResultTokenLimit, compactionThreshold, compactionKeepRecent: 4, web, mcpServers: testMcpServers, skillRoot, pluginRegistry, automaticLoopPluginIDs, maxSubagentConcurrentChildren, subagentResponseWindowMs, subagentMaxMissedAttempts })
  : await createSqliteRuntime({ databasePath: resolve(dataDirectory, "nexum.db"), attachmentResources, modelTimeoutMs, pluginModelMaxDurationMs, firstTokenTimeoutMs, cancelSettleTimeoutMs: 5_000, contextCompaction, requestContextBudget, toolResultTokenBudget, singleToolResultTokenLimit, compactionThreshold, compactionKeepRecent: 4, web, mcpServers: testMcpServers, skillRoot, pluginRegistry, automaticLoopPluginIDs, maxSubagentConcurrentChildren, subagentResponseWindowMs, subagentMaxMissedAttempts })
installNexumTestFunctionCallingTools(runtime.sessionToolRuntime, functionCallingToolGroups, {
  dynamicAttachments: true,
  resolvers: createNexumTestFunctionCallingToolResolvers(functionCallingToolSources),
})
const server = await startNexumServer({
  port: API_PORT,
  runtime,
  corsOrigins: UI_ORIGINS,
  attachmentResourceStore,
})
let stopping = false
let workbench: ReturnType<typeof Bun.spawn> | undefined
const stop = async (): Promise<void> => {
  if (stopping) return
  stopping = true
  workbench?.kill()
  if (workbench) await workbench.exited
  await server.stop(true)
  await runtime.close()
}

process.once("SIGINT", () => void stop())
process.once("SIGTERM", () => void stop())

await superviseWorkbench({
  spawn: () => {
    workbench = Bun.spawn(["bun", "run", "dev:ui", "--", "--host", "127.0.0.1", "--port", String(UI_PORT)], {
      cwd: workbenchDirectory,
      env: createTestWorkbenchUiEnvironment(API_PORT, process.env),
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    })
    return workbench
  },
  delay: (milliseconds) => Bun.sleep(milliseconds),
  shouldStop: () => stopping,
})
await stop()
function readPositiveIntegerEnv(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isSafeInteger(value) && value > 0 ? value : fallback
}
