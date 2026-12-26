import { expect, test } from "bun:test"
import { CHAT_PROTOCOL_METHODS, type ChatProtocolAdapter, summarizePermissionRules } from "../src/index.ts"

test("ChatProtocolAdapter exposes the complete chat protocol boundary", () => {
  expect(CHAT_PROTOCOL_METHODS).toEqual([
    "loadHistory",
    "loadState",
    "loadInteractions",
    "subscribeEvents",
    "listSkills",
    "loadSessionSkills",
    "enableSessionSkill",
    "disableSessionSkill",
    "sendMessage",
    "steerMessage",
    "replyPermission",
    "replyQuestion",
    "cancelQuestion",
    "cancelRun",
    "continueRun",
    "updateSessionPrompt",
    "listGoals",
    "getGoal",
    "pauseGoal",
    "resumeGoal",
    "replaceGoal",
    "cancelGoal",
    "loadModelPools",
    "loadAttachmentLimits",
    "updateSessionModels",
    "listSubagents",
    "getSubagent",
    "startSubagent",
    "promptSubagent",
    "cancelSubagent",
    "closeSubagent",
    "getSubagentResult",
    "listSubagentPermissions",
    "replySubagentPermission",
  ])

  const adapter: ChatProtocolAdapter = {
    loadHistory: async () => ({ messages: [], total: 0, hasMore: false, snapshotID: "snapshot-001" }),
    loadState: async () => ({
      session: {
        id: "session-001",
        name: "测试 Session",
        directory: "/tmp/nexum",
        status: "idle",
        mode: "build",
        createdAt: "2026-11-24T00:00:00.000Z",
        updatedAt: "2026-11-24T00:00:00.000Z",
      },
      pendingPermissions: [],
      pendingQuestions: [],
      recoveryRequired: [],
      canContinue: false,
      canCancel: false,
      lastSequence: 0,
    }),
    loadInteractions: async () => [],
    subscribeEvents: async function* () {},
    listSkills: async () => [],
    loadSessionSkills: async () => [],
    enableSessionSkill: async ({ skillID }) => ({ skillID, skillDigest: "digest-001", status: "enabled", updatedAt: "2026-11-24T00:00:00.000Z" }),
    disableSessionSkill: async () => undefined,
    sendMessage: async () => undefined,
    steerMessage: async () => undefined,
    replyPermission: async () => undefined,
    replyQuestion: async () => undefined,
    cancelQuestion: async () => undefined,
    cancelRun: async () => undefined,
    continueRun: async () => undefined,
    updateSessionPrompt: async () => undefined,
    listGoals: async () => [],
    getGoal: async () => ({
      goalID: "goal-001",
      sessionID: "session-001",
      objective: "测试目标",
      successCriteria: ["测试通过"],
      status: "created",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    pauseGoal: async () => ({
      goalID: "goal-001",
      sessionID: "session-001",
      objective: "测试目标",
      successCriteria: ["测试通过"],
      status: "paused",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    resumeGoal: async () => ({
      goalID: "goal-001",
      sessionID: "session-001",
      objective: "测试目标",
      successCriteria: ["测试通过"],
      status: "active",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    replaceGoal: async () => ({
      goalID: "goal-001",
      sessionID: "session-001",
      objective: "新目标",
      successCriteria: ["新标准"],
      status: "created",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    cancelGoal: async () => ({
      goalID: "goal-001",
      sessionID: "session-001",
      objective: "测试目标",
      successCriteria: ["测试通过"],
      status: "cancelled",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    loadModelPools: async () => ({ llm: [], multimodal: [] }),
    loadAttachmentLimits: async () => ({
      maxFileBytes: 100 * 1024 * 1024,
      maxBatchBytes: 256 * 1024 * 1024,
      maxAttachments: 10,
      maxInlineImageBytes: 20 * 1024 * 1024,
    }),
    updateSessionModels: async () => ({
      id: "session-001",
      name: "测试 Session",
      directory: "/tmp/nexum",
      status: "idle",
      mode: "build",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    listSubagents: async () => [],
    getSubagent: async () => ({
      parentSessionID: "session-001",
      childSessionID: "child-001",
      name: "reviewer",
      label: "Review",
      taskPreview: "检查代码",
      mode: "continuable",
      status: "completed",
      depth: 1,
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
      elapsedMs: 100,
    }),
    startSubagent: async () => ({
      parentSessionID: "session-001",
      childSessionID: "child-001",
      name: "reviewer",
      mode: "continuable",
      status: "started",
      executionID: "execution-001",
      idempotent: false,
    }),
    promptSubagent: async () => ({
      parentSessionID: "session-001",
      childSessionID: "child-001",
      name: "reviewer",
      mode: "continuable",
      status: "started",
      executionID: "execution-002",
      idempotent: false,
    }),
    cancelSubagent: async () => ({ childSessionID: "child-001", status: "cancelled" }),
    closeSubagent: async () => ({ parentSessionID: "session-001", childSessionID: "child-001", status: "closed", closedAt: "2026-11-24T00:00:02.000Z", idempotent: false }),
    getSubagentResult: async () => ({
      resultID: "child-001:execution-001",
      parentSessionID: "session-001",
      childSessionID: "child-001",
      executionID: "execution-001",
      status: "completed",
      summary: "完成",
      completedAt: "2026-11-24T00:00:01.000Z",
      version: 1,
    }),
    listSubagentPermissions: async () => [],
    replySubagentPermission: async () => undefined,
  }

  expect(Object.keys(adapter).sort()).toEqual([...CHAT_PROTOCOL_METHODS].sort())
})

test("summarizePermissionRules derives mode and counts extra grants", () => {
  // 空规则：回落到每次询问
  expect(summarizePermissionRules([])).toEqual({ mode: "ask", extraGrants: 0 })
  // 仅 allow *：完全访问
  expect(summarizePermissionRules([{ scope: "global", resource: "*", effect: "allow" }])).toEqual({ mode: "full", extraGrants: 0 })
  // allow * + 风险 ask：智能审批，风险规则不计入额外放行
  expect(summarizePermissionRules([
    { scope: "global", resource: "*", effect: "allow" },
    { scope: "global", resource: "rm *", effect: "ask" },
  ])).toEqual({ mode: "balanced", extraGrants: 0 })
  // allow * + 具体放行：完全访问，放行规则计入额外数量
  expect(summarizePermissionRules([
    { scope: "global", resource: "*", effect: "allow" },
    { scope: "global", resource: "npm *", effect: "allow" },
  ])).toEqual({ mode: "full", extraGrants: 1 })
  // 仅 ask *：仍是每次询问；该通配不属于模式形状，计入额外规则数量（与宿主侧推导一致）
  expect(summarizePermissionRules([{ scope: "global", resource: "*", effect: "ask" }])).toEqual({ mode: "ask", extraGrants: 1 })
  // 会话级规则不参与推导
  expect(summarizePermissionRules([
    { scope: "session", resource: "*", effect: "allow" },
  ])).toEqual({ mode: "ask", extraGrants: 0 })
})
