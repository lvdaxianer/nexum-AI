import { createPostgresRuntime, createSqliteRuntime } from "@nexum/application"
import {
  createNexumWorkbenchPluginRegistry,
  NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS,
} from "./plugin-config"
import type { ContextCompactionPort, ModelMessage } from "@nexum/core"
import { startNexumServer } from "@nexum/server"
import { homedir } from "node:os"
import { resolve } from "node:path"
import { superviseWorkbench } from "./dev-workbench"
import { createTestMcpStdioConfig, parseTestMcpScenario } from "./test-mcp"
import { createNexumTestWebOptions } from "./web-config"

const dataDirectory = process.env.NEXUM_TEST_DATA_DIR ?? resolve(import.meta.dir, "../.nexum-test")
const workbenchDirectory = resolve(import.meta.dir, "..")
const skillRoot = process.env.NEXUM_TEST_SKILL_ROOT ?? homedir()
const UI_PORT = 11111
const UI_ORIGINS = [`http://127.0.0.1:${UI_PORT}`, `http://localhost:${UI_PORT}`]
// Workbench 允许复杂需求长时间停留在模型或工具调用中。Core 的默认值专门
// 面向快速失败测试；开发工作台使用更宽的窗口，避免正常的长模型调用被误判为失联。
const subagentResponseWindowMs = readPositiveIntegerEnv("NEXUM_TEST_SUBAGENT_RESPONSE_WINDOW_MS", 60_000)
const subagentMaxMissedAttempts = readPositiveIntegerEnv("NEXUM_TEST_SUBAGENT_MAX_MISSED_ATTEMPTS", 180)
const testMcpScenario = parseTestMcpScenario(process.env.NEXUM_TEST_MCP_SCENARIO)
const testMcpServers = [createTestMcpStdioConfig({ cwd: workbenchDirectory, scenario: testMcpScenario })]
const pluginRegistry = createNexumWorkbenchPluginRegistry([resolve(workbenchDirectory, "plugins")])
const automaticLoopPluginIDs = [...NEXUM_WORKBENCH_AUTOMATIC_LOOP_PLUGIN_IDS]
const compactionThreshold = Number(process.env.NEXUM_TEST_COMPACTION_THRESHOLD ?? 0) || undefined
const web = createNexumTestWebOptions(process.env.NEXUM_AI_USE)
const contextCompaction: ContextCompactionPort | undefined = compactionThreshold
  ? {
      estimate: estimateCompactionTokens,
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
  ? await createPostgresRuntime({ databaseUrl: process.env.NEXUM_POSTGRES_URL, contextCompaction, compactionThreshold, compactionKeepRecent: 4, web, mcpServers: testMcpServers, skillRoot, pluginRegistry, automaticLoopPluginIDs, subagentResponseWindowMs, subagentMaxMissedAttempts })
  : await createSqliteRuntime({ databasePath: resolve(dataDirectory, "nexum.db"), contextCompaction, compactionThreshold, compactionKeepRecent: 4, web, mcpServers: testMcpServers, skillRoot, pluginRegistry, automaticLoopPluginIDs, subagentResponseWindowMs, subagentMaxMissedAttempts })
const server = await startNexumServer({
  port: 4097,
  runtime,
  corsOrigins: UI_ORIGINS,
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
      env: process.env,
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

function estimateCompactionTokens(messages: readonly ModelMessage[]): number {
  return messages.reduce((total, message) => total + Math.ceil(String(message.content ?? "").length / 4), 0)
}

function readPositiveIntegerEnv(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isSafeInteger(value) && value > 0 ? value : fallback
}
