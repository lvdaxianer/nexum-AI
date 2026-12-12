# Nexum 产品上下文与 Agent MCP 注册 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让整个 Nexum Agent 只围绕一个产品 `nexum-ai` 工作，并能通过自然语言调用通用的 MCP 注册工具，把任意已知 MCP Server 注册、连接并反馈 Runtime 的实际状态。

**Architecture:** 在 Core 增加产品级系统上下文，作为所有 Agent 回合的稳定基础提示，而不是把产品规则埋在 MCP 专项提示里。Application 增加 MCP 名称解析和 Agent 管理工具，管理工具只调用 `NexumMcpRuntime`，不让模型直接拼接底层配置；已有 MCP Registry 负责 Global/Session 生命周期、连接和工具目录。Server、Client 和 Web 继续读取 Runtime 的统一快照，UI 只展示一个 nexum-ai Runtime 的 MCP 列表。

**Tech Stack:** Bun、TypeScript、`@nexum/core`、`@nexum/application`、`@nexum/server`、`@nexum/client`、MCP TypeScript SDK、SolidJS、OpenSpec。

---

## Scope and prerequisites

本计划建立在已完成的 MCP Runtime 注册和右下角抽屉能力之上，复用以下现有契约，不重新设计：

- `openspec/specs/mcp-runtime-registration/spec.md`
- `openspec/specs/mcp-runtime-control-surface/spec.md`
- `packages/nexum-core/src/mcp.ts` 中的 `McpRegistry`、Scope 和状态模型
- `packages/nexum-application/src/index.ts` 中的 `NexumMcpRuntime`
- `packages/nexum-application/src/local-tools.ts` 中的统一 Function Calling 工具目录
- `packages/nexum-server/src/index.ts` 中的 MCP 控制面

本计划新增的范围是：

1. 全局产品身份和层级术语。
2. Agent 对 MCP 管理动作的真实工具调用。
3. 任意命名 MCP 的 canonical identity、安全解析和去重；Context7 只是第一个 preset，不进入共通上下文。
4. 工具执行后 UI 根据 Runtime 实际状态刷新。

不在范围内：把任意第三方客户端的全部配置格式自动导入为产品；让模型直接读取密钥；通过普通文本解析模型声称的“已注册”状态；重新实现 MCP transport、OAuth 或 Session 清理。

## Canonical vocabulary

实现和测试必须统一使用以下词汇：

```text
产品：nexum-ai
运行时：nexum-ai Runtime
注册中心：MCP Registry
实体：MCP Server
工具：MCP Tool
配置来源：Configuration Source
运行状态：pending / retrying / connected / failed / needs_auth / disabled
```

以下内容永远不是产品，也不是 MCP Server：Core、Application、Protocol、Server、Client、Runtime、CLI、Web UI、数据库、配置文件、工作区、环境和 Session。

共通上下文只描述产品身份、层级关系、实体归属、配置来源和 Runtime 状态，不写入任何具体 MCP、插件、模型、数据库或供应商名称，也不包含某个领域的专用操作规则。

MCP 数量只从 Runtime Registry 计算。配置文件数量、数据库数量、客户端数量和环境数量不能参与 MCP 计数。

## File map

- Create: `packages/nexum-core/src/product-context.ts` — 产品级系统上下文常量和版本化文案。
- Modify: `packages/nexum-core/src/role-prompt.ts` — 将产品上下文并入默认角色提示词。
- Modify: `packages/nexum-core/src/index.ts` — 导出产品上下文。
- Create: `packages/nexum-application/src/mcp-registration.ts` — MCP 名称解析、配置来源适配和安全注册结果。
- Modify: `packages/nexum-application/src/index.ts` — 暴露解析器选项并把它接入 Tool Registry。
- Modify: `packages/nexum-application/src/local-tools.ts` — 增加 Agent 可调用的 `mcp_registry` 工具。
- Modify: `packages/nexum-core/src/tools.ts` — 为 MCP 管理动作生成稳定的权限 action/resource。
- Modify: `packages/nexum-core/src/permission-policy.ts` — 将 Global MCP 变更标记为可审计的外部状态变更。
- Modify: `packages/nexum-application/test/mcp-tools.test.ts` — 工具定义、作用域和真实 Runtime 调用测试。
- Create: `packages/nexum-application/test/mcp-registration.test.ts` — 通用 MCP 解析、去重、脱敏和失败结果测试；Context7 只作为一个 preset fixture。
- Create: `packages/nexum-core/test/product-context.test.ts` — 产品上下文术语约束测试。
- Modify: `packages/nexum-core/test/tools.test.ts` — MCP 管理工具权限归一化测试。
- Modify: `packages/nexum-server/test/mcp-api.test.ts` — Agent 工具执行后的状态查询契约测试。
- Modify: `packages/nexum-chat-surface/src/i18n.ts` — 统一 MCP 状态和产品级 UI 文案。
- Modify: `packages/nexum-test/src/main.tsx` — 右下角 MCP 指示器、抽屉和通知使用统一术语，并在管理工具完成后刷新。
- Modify: `packages/nexum-test/src/mcp-state.ts` — 统一状态摘要和 `connected/registered` 计数语义。
- Modify: `packages/nexum-test/test/mcp-state.test.ts` — 计数和文案状态测试。
- Modify: `docs/zh-CN/capabilities/mcp.md` — 记录用户话术、状态和配置来源边界。
- Modify: `docs/capabilities/mcp.md` — 同步英文契约。
- Create after approval: `openspec/changes/nexum-product-context-agent-mcp/` — OpenSpec proposal、design、tasks 和增量 specs。

## Task 1: Define the product-level context

**Files:**

- Create: `packages/nexum-core/src/product-context.ts`
- Modify: `packages/nexum-core/src/role-prompt.ts`
- Modify: `packages/nexum-core/src/index.ts`
- Create: `packages/nexum-core/test/product-context.test.ts`

- [ ] **Step 1: Write the failing product context test**

测试必须断言默认产品上下文包含以下不可变事实：唯一产品是 `nexum-ai`；Core/Application/Protocol/Server/Client/Runtime 是内部层；配置、数据库、客户端和环境不是产品；所有功能归属于 nexum-ai；不得根据配置来源数量、存储数量或环境数量推断产品或实体数量。

目标测试结构：

```ts
import { expect, test } from "bun:test"
import { NEXUM_PRODUCT_CONTEXT } from "../src/product-context.ts"

test("declares one nexum-ai product and internal implementation layers", () => {
  expect(NEXUM_PRODUCT_CONTEXT).toContain("当前系统只有一个产品：nexum-ai")
  expect(NEXUM_PRODUCT_CONTEXT).toContain("Core、Application、Protocol、Server、Client、Runtime")
  expect(NEXUM_PRODUCT_CONTEXT).toContain("禁止把模块、数据库、配置来源、客户端或环境解释为多个产品")
  expect(NEXUM_PRODUCT_CONTEXT).not.toContain("Context7")
  expect(NEXUM_PRODUCT_CONTEXT).not.toContain("MCP Server")
})
```

- [ ] **Step 2: Run the RED test**

Run: `bun test packages/nexum-core/test/product-context.test.ts`

Expected: FAIL because `product-context.ts` and `NEXUM_PRODUCT_CONTEXT` do not exist.

- [ ] **Step 3: Add the product context and compose the default role prompt**

`packages/nexum-core/src/product-context.ts` 导出 `NEXUM_PRODUCT_CONTEXT`，只描述产品身份和架构层级，不描述 MCP 的具体执行动作。`packages/nexum-core/src/role-prompt.ts` 将默认提示词改成以下结构：

```ts
import { NEXUM_PRODUCT_CONTEXT } from "./product-context.js"

export const NEXUM_DEFAULT_ROLE_PROMPT = `${NEXUM_PRODUCT_CONTEXT}

你是 Nexum Agent。请理解任务并回答；需要解释时保持清晰、简洁。遵守系统和用户指令，不编造执行结果。只有实际工具结果才能证明动作已完成。`
```

产品上下文必须作为系统消息的一部分发送，并继续使用现有 `runtime:default-role` source ID，不写入 Session 历史。

- [ ] **Step 4: Run Core tests and typecheck**

Run:

```bash
bun test packages/nexum-core/test/product-context.test.ts packages/nexum-core/test/project-context.test.ts
bun typecheck --cwd packages/nexum-core
```

Expected: PASS，且没有改变项目上下文加载和压缩行为。

- [ ] **Step 5: Commit the isolated Core context change**

```bash
git add packages/nexum-core/src/product-context.ts packages/nexum-core/src/role-prompt.ts packages/nexum-core/src/index.ts packages/nexum-core/test/product-context.test.ts
git commit -m "feat(core): define nexum-ai product context"
```

## Task 2: Add a generic MCP identity resolver and provider adapter

**Files:**

- Create: `packages/nexum-application/src/mcp-registration.ts`
- Modify: `packages/nexum-application/src/index.ts`
- Create: `packages/nexum-application/test/mcp-registration.test.ts`

- [ ] **Step 1: Write failing resolver tests**

覆盖以下场景：

- 同一个 MCP 的大小写、分隔符和展示名称别名只解析为一个 canonical ID。
- provider preset 的连接配置不把 API Key 返回给模型；Context7 只作为一个具体 preset 测试。
- 同一个 canonical ID 重复注册到相同 Scope 时返回现有状态，而不是创建第二条记录。
- Global 和当前 Session 是两个生命周期 Scope，但 UI 计数仍由合并后的 Runtime 可见快照计算。
- 未知名称返回稳定的 `MCP Server 不存在或未配置`，而不是编造配置。
- 配置来源只作为内部诊断字段，不能进入 Agent 普通结果。

- [ ] **Step 2: Run the RED tests**

Run: `bun test packages/nexum-application/test/mcp-registration.test.ts`

Expected: FAIL because the generic resolver and provider adapter do not exist.

- [ ] **Step 3: Define the Application resolver port**

`mcp-registration.ts` 增加以下边界类型：

```ts
export type NexumMcpRegistrationTarget = string

export type NexumMcpRegistrationRequest = {
  readonly target: NexumMcpRegistrationTarget
  readonly scope: "global" | "session"
  readonly sessionID?: string
}

export interface NexumMcpRegistrationResolver {
  readonly canonicalize: (target: string) => string
  readonly resolve: (target: string) => Promise<McpServerConfig | undefined>
}
```

解析器按 canonical ID 工作：先查通用 provider/preset registry，再查经过授权的配置来源适配器；不允许模型传入原始 headers、env、OAuth token 或任意命令字符串作为注册参数。具体 provider preset 只返回非敏感连接配置，凭据由现有 `McpCredentialStore` 和 Connector 处理。Context7 只能作为 registry 中的一条 preset 数据，不能进入 `NEXUM_PRODUCT_CONTEXT` 或默认角色提示词。

- [ ] **Step 4: Wire the resolver into Application options**

在 `NexumApplicationOptions` 增加可选的 `mcpRegistrationResolver`，默认创建通用 resolver 和 provider/preset registry。`NexumDefaultRuntime` 暴露同一个 resolver，保证 Server/API 和 Agent Tool 使用相同的 canonical identity 逻辑。

Resolver 只负责名称到安全配置的解析；注册、持久化、连接、Scope 和错误回滚继续由现有 `NexumMcpRuntime` 执行。

- [ ] **Step 5: Run GREEN and Application typecheck**

Run:

```bash
bun test packages/nexum-application/test/mcp-registration.test.ts
bun typecheck --cwd packages/nexum-application
```

Expected: Resolver tests pass，且没有让 Application 依赖 Server 或 Client。

- [ ] **Step 6: Commit the identity adapter**

```bash
git add packages/nexum-application/src/mcp-registration.ts packages/nexum-application/src/index.ts packages/nexum-application/test/mcp-registration.test.ts
git commit -m "feat(application): normalize MCP registration identities"
```

## Task 3: Expose a real generic Agent MCP registry tool

**Files:**

- Modify: `packages/nexum-application/src/local-tools.ts`
- Modify: `packages/nexum-application/src/index.ts`
- Modify: `packages/nexum-core/src/tools.ts`
- Modify: `packages/nexum-core/src/permission-policy.ts`
- Modify: `packages/nexum-application/test/mcp-tools.test.ts`
- Modify: `packages/nexum-core/test/tools.test.ts`

- [ ] **Step 1: Write the failing Agent tool tests**

测试必须验证：

- `mcp_registry` 出现在 Agent 的工具定义中，但仅在 MCP Runtime 和 resolver 同时存在时出现。
- `register` 只接受 `target`、可选 `scope` 和当前 Session 自动推导的 Session ID。
- 用户明确要求 Global 时调用 `registerGlobal`，未指定 Scope 时调用 `registerSession`。
- Tool result 只包含 canonical server ID、状态、transport、scope 和工具数量，不包含 headers、env、API Key 或原始配置来源路径。
- Runtime 返回失败时，工具返回失败结果，Agent 不能得到成功文本。
- `status`、`retry`、`enable`、`disable` 和 `remove` 始终基于实际 Registry 状态执行。

目标模型工具定义：

```ts
const mcpRegistryDefinition: ModelToolDefinition = {
  name: "mcp_registry",
  description: "管理 nexum-ai Runtime 中的 MCP Server；所有成功或失败结果必须以 Runtime 实际状态为准。",
  parameters: {
    type: "object",
    properties: {
      operation: { type: "string", enum: ["register", "status", "retry", "enable", "disable", "remove"] },
      target: { type: "string", description: "MCP Server 的名称或已注册别名" },
      scope: { type: "string", enum: ["global", "session"], description: "未指定时使用当前 Session" },
    },
    required: ["operation", "target"],
    additionalProperties: false,
  },
}
```

- [ ] **Step 2: Run the RED tests**

Run:

```bash
bun test packages/nexum-application/test/mcp-tools.test.ts packages/nexum-core/test/tools.test.ts
```

Expected: FAIL because `mcp_registry` is not in the builtin definitions and no execution branch exists.

- [ ] **Step 3: Implement the minimal execution path**

在 `NexumToolRegistryOptions` 增加 `mcpRuntime` 和 `mcpRegistrationResolver`。`createNexumToolRegistry` 将 `mcp_registry` 放入 builtin definitions；执行时：

```ts
if (request.toolName === "mcp_registry") {
  return executeMcpRegistryTool({ runtime: options.mcpRuntime, resolver: options.mcpRegistrationResolver, request })
}
```

`executeMcpRegistryTool` 必须按以下顺序工作：解析并校验输入；根据 Scope 选择 Runtime 方法；等待真实状态；生成脱敏 JSON 结果。Global disable/remove 继续通过现有权限和 UI 确认机制控制，工具不能绕过权限端口。

- [ ] **Step 4: Normalize permissions for MCP management**

在 `normalizeNexumToolRequest` 中将 MCP 管理动作映射为稳定的 action/resource：

```text
action: "mcp.manage"
resource: "mcp:<canonical-server-id>:<scope>"
```

在 `permission-policy.ts` 中把 `mcp.manage` 视为外部状态变更；读取状态可以复用只读策略，Global disable/remove/replace 必须保留可审计权限请求。工具执行不得使用 shell 或绕过 `PermissionPort`。

- [ ] **Step 5: Run GREEN and package checks**

Run:

```bash
bun test packages/nexum-application/test/mcp-tools.test.ts packages/nexum-core/test/tools.test.ts
bun typecheck --cwd packages/nexum-core
bun typecheck --cwd packages/nexum-application
```

Expected: Agent 工具能真实调用 Runtime，且现有 MCP Tool Function Calling 测试继续通过。

- [ ] **Step 6: Commit the Agent management tool**

```bash
git add packages/nexum-application/src/local-tools.ts packages/nexum-application/src/index.ts packages/nexum-core/src/tools.ts packages/nexum-core/src/permission-policy.ts packages/nexum-application/test/mcp-tools.test.ts packages/nexum-core/test/tools.test.ts
git commit -m "feat(application): add agent MCP registry tool"
```

## Task 4: Make Runtime state the only source of truth after tool execution

**Files:**

- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-server/src/index.ts`
- Modify: `packages/nexum-server/test/mcp-api.test.ts`
- Modify: `packages/nexum-client/src/index.ts`
- Test: `packages/nexum-test/test/mcp-state.test.ts`

- [ ] **Step 1: Add failing state consistency tests**

覆盖完整流程：Agent 工具注册 Context7 后，`mcp.list` 返回同一个 canonical server；注册失败时列表仍为空；重复注册不会返回第二个 server；Tool result 和 HTTP 列表的 status、scope、transport 一致。

- [ ] **Step 2: Run RED**

Run:

```bash
bun test packages/nexum-server/test/mcp-api.test.ts packages/nexum-test/test/mcp-state.test.ts
```

Expected: 目前没有 Agent 管理工具完成后的状态一致性断言，新增场景失败。

- [ ] **Step 3: Publish an MCP registry update signal**

在已有 `NexumEventHub`/Runtime event pipeline 中增加一个最小的 `mcp.registry.updated` 事件，只携带 `serverID`、Scope 和安全状态摘要，不携带配置密钥。Server 继续通过现有 SSE/event surface 转发；Client 在收到事件后失效 MCP 列表缓存。

事件只记录不可约的新事实：注册、连接状态或工具目录变化。不要在事件中重复存储完整 MCP 配置。

- [ ] **Step 4: Refresh tool catalog and public list from the event**

`NexumToolRegistry` 在注册、连接或工具目录变化后刷新对应 Session 的 MCP definitions；Server `GET /api/experimental/nexum/mcp` 和 Client list 仍从 Registry snapshot 读取。禁止使用 Agent 最终文本作为状态来源。

- [ ] **Step 5: Run GREEN and API documentation gate**

Run:

```bash
bun test packages/nexum-server/test/mcp-api.test.ts packages/nexum-test/test/mcp-state.test.ts
bun typecheck --cwd packages/nexum-server
bun typecheck --cwd packages/nexum-client
```

如果新增或修改公开 HTTP/SSE 事件契约，按项目要求更新 `packages/client` 生成文件流程和对应 API 文档；不得直接编辑生成文件。

- [ ] **Step 6: Commit the state-source change**

```bash
git add packages/nexum-core/src/index.ts packages/nexum-server/src/index.ts packages/nexum-server/test/mcp-api.test.ts packages/nexum-client/src/index.ts packages/nexum-test/test/mcp-state.test.ts
git commit -m "feat(runtime): publish authoritative MCP updates"
```

## Task 5: Align the bottom-right indicator and drawer language

**Files:**

- Modify: `packages/nexum-chat-surface/src/i18n.ts`
- Modify: `packages/nexum-test/src/mcp-state.ts`
- Modify: `packages/nexum-test/src/main.tsx`
- Modify: `packages/nexum-test/test/mcp-state.test.ts`

- [ ] **Step 1: Add failing UI summary tests**

断言：

- `MCP connected/registered` 的分子是 `connected`，分母是当前可见 Runtime Registry 的 Server 数量。
- 不显示 Global/Session 两个数量。
- 空状态使用“暂无已注册 MCP Server”，不使用“未配置产品”或数据库名称。
- 列表行只展示 `Context7 MCP Server`、状态、transport、工具数和必要 Scope 详情。
- Global disable 的确认文案说明会影响所有 Session。

- [ ] **Step 2: Run RED**

Run: `bun test packages/nexum-test/test/mcp-state.test.ts`

Expected: 新增的统一文案和 count semantics 断言失败。

- [ ] **Step 3: Update canonical UI copy**

统一使用：

```text
MCP 1/1
nexum-ai Runtime
Context7 MCP Server
已连接
2 个工具
```

移除或禁止：数据库名、配置来源名、“多个注册点”、“多个产品”和“产品运行时 1 个 MCP”等文案。

- [ ] **Step 4: Connect refresh to the authoritative event**

右下角指示器和右侧抽屉收到 `mcp.registry.updated` 后刷新列表；Agent `mcp_registry` 工具完成后，即使抽屉未打开，指示器也必须更新。抽屉打开时保留旧列表直到新快照到达，沿用当前 loading/error/retry 交互。

- [ ] **Step 5: Run UI checks**

Run:

```bash
bun test packages/nexum-test/test/mcp-state.test.ts
bun typecheck --cwd packages/nexum-test
bun test packages/nexum-chat-surface/test/session-prompt-editor.test.ts
```

Expected: 指示器和抽屉只展示单一 nexum-ai Runtime 语义。

- [ ] **Step 6: Commit the UI terminology change**

```bash
git add packages/nexum-chat-surface/src/i18n.ts packages/nexum-test/src/mcp-state.ts packages/nexum-test/src/main.tsx packages/nexum-test/test/mcp-state.test.ts
git commit -m "fix(web): unify nexum-ai MCP terminology"
```

## Task 6: Document the user-facing language and OpenSpec contract

**Files:**

- Create after plan approval: `openspec/changes/nexum-product-context-agent-mcp/proposal.md`
- Create after plan approval: `openspec/changes/nexum-product-context-agent-mcp/design.md`
- Create after plan approval: `openspec/changes/nexum-product-context-agent-mcp/tasks.md`
- Create after plan approval: `openspec/changes/nexum-product-context-agent-mcp/specs/product-context/spec.md`
- Create after plan approval: `openspec/changes/nexum-product-context-agent-mcp/specs/agent-mcp-registration/spec.md`
- Modify: `docs/zh-CN/capabilities/mcp.md`
- Modify: `docs/capabilities/mcp.md`

- [ ] **Step 1: Write OpenSpec requirements after user approval**

要求必须覆盖：单一产品上下文、内部层级不可当作产品、MCP canonical identity、自然语言工具调用、真实 Runtime 状态、Scope 默认值、凭据不进入模型上下文、重复注册幂等、Global 变更权限和 UI 刷新。

- [ ] **Step 2: Validate OpenSpec before implementation**

Run: `openspec validate nexum-product-context-agent-mcp --strict`

Expected: OpenSpec 结构、引用和场景全部通过。若 OpenSpec 计划与本计划有实质差异，返回计划审批，不直接实现偏差。

- [ ] **Step 3: Document canonical user phrases**

文档固定以下映射：

```text
注册/接入 Context7 → 在 nexum-ai Runtime 注册并尝试连接 Context7 MCP Server
注册到当前会话 → Session Scope
注册到全局 → Global Scope
重试 Context7 → 对已注册 Server 重新连接
禁用 Context7 → 停止连接但保留注册记录
```

文档必须明确：Agent 成功回复只能基于 Tool result 和 Runtime snapshot，不能基于配置来源或数据库表格推断。

- [ ] **Step 4: Run documentation checks**

Run: `bun run verify:docs`

Expected: 文档中的术语、API 入口和 OpenSpec 引用一致。

- [ ] **Step 5: Commit documentation with the first implementation task**

OpenSpec 文件不单独创建规划提交；按项目 workflow，随第一个相关实现任务进入同一个原子提交，并在提交正文中说明产品上下文和 Agent MCP 注册的边界。

## Task 7: End-to-end verification and closeout

**Files:**

- Test: `packages/nexum-application/test/mcp-registration.test.ts`
- Test: `packages/nexum-application/test/mcp-tools.test.ts`
- Test: `packages/nexum-server/test/mcp-api.test.ts`
- Test: `packages/nexum-test/test/mcp-state.test.ts`
- Verification: `openspec/changes/nexum-product-context-agent-mcp/`

- [ ] **Step 1: Exercise natural-language registration through the tool boundary**

使用测试 Runtime 验证以下结果：

```text
输入：注册 context7
结果：Session 级 Context7 MCP Server，Runtime 状态为 pending 或 connected

输入：注册 context7 到全局
结果：Global 级 Context7 MCP Server，Runtime 状态为 pending 或 connected

输入：查看 MCP 状态
结果：只返回 nexum-ai Runtime 的实际注册和连接数量

输入：再次注册 context7
结果：不创建第二条同 Scope 记录
```

- [ ] **Step 2: Verify no false success path**

让 resolver 返回未知名称、Connector 返回连接失败、CredentialStore 返回 needs-auth；每种情况下 Agent Tool result 必须是失败或等待授权，UI 不能显示 connected，模型也不能获得“已成功”结果。

- [ ] **Step 3: Run focused package checks**

Run:

```bash
bun test packages/nexum-core/test/product-context.test.ts packages/nexum-core/test/tools.test.ts
bun test packages/nexum-application/test/mcp-registration.test.ts packages/nexum-application/test/mcp-tools.test.ts
bun test packages/nexum-server/test/mcp-api.test.ts
bun test packages/nexum-test/test/mcp-state.test.ts
```

- [ ] **Step 4: Run repository verification**

Run from the repository root:

```bash
bun run check
bun run verify:docs
```

Run official TypeScript publishing checks from each affected package when package `typecheck:tsc` exists; do not run tests from the repository root.

- [ ] **Step 5: Perform review and final audit**

审查以下内容：Core → Application → Protocol/Server → Client 的依赖方向；敏感信息是否只留在 CredentialStore；Agent Tool 是否绕过 PermissionPort；UI 是否只读 Runtime snapshot；是否存在“多个产品”“多个注册点”或数据库驱动 MCP 计数的残留文案；所有 OpenSpec checkbox、测试、API 文档和提交记录是否一致。

- [ ] **Step 6: Archive and integrate**

所有任务和审查通过后，按现有 workflow 归档 OpenSpec change，将工作树合并回 `develop`，确认 `git status --short` 为空，并保留最终验证命令和结果。

## Acceptance criteria

实现完成必须同时满足：

1. 任意 Agent 回合都能看到唯一产品身份 `nexum-ai`，不会把内部层级或数据库解释为产品。
2. “注册一个已知 MCP Server”会调用真实 `mcp_registry` Tool，而不是生成一段没有副作用的说明。
3. 每个 MCP Server 在 Runtime 中按 canonical ID 去重；重复注册不会出现第二个同 Scope Server。
4. Tool result、HTTP API、Client 和 UI 对注册状态使用同一份 Runtime snapshot。
5. 连接失败、需要授权和禁用状态都不会被模型误报为成功。
6. API Key、Authorization、环境变量和 OAuth token 不进入模型上下文、Tool result、事件、日志或 UI。
7. 右下角只显示 `connected / registered`，不拆 Global/Session 数量；抽屉可以展示单条记录的 Scope 详情。
8. Global 变更可审计，Global disable/remove 仍然有明确的全 Session 影响提示。
9. OpenCode 的 `add/list/connect/disconnect/remove` 语义与 Nexum 的 `register/status/retry/enable/disable/remove` 映射清晰，不再出现“多个产品”或“多个注册点”的表述；Context7 只存在于具体 preset/adapter 层，不存在于共通产品上下文。
