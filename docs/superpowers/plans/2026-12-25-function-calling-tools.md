# Function Calling Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立与 Agent 解耦、通过协议和抽象 Port 运行、默认不注入但可通过稳定 Subpath 导出的预制 Function Calling Tool 体系，并支持 100 MiB CSV 的有界结构化查询。

**Architecture:** `@nexum/protocol` 持有可序列化 Tool/Group/Invocation/Result 契约；新增内部 `@nexum/function-calling` 只提供预制 Tool、Group、Registry 和抽象数据源 Port；Application 绑定真实附件、CSV、工作区等适配器，Session Tool Runtime 只接收宿主显式注入的 Catalog。外部用户从单一公共包的 `nexum-ai/function-calling/...` subpath 导入。

**Tech Stack:** Bun、TypeScript、Nexum Protocol/Core/Application/Server、现有 attachment resource store、流式 CSV 解析、JSON Schema、Turbo、OpenSpec。

---

## Task 1: Protocol Function Calling Contracts

**Files:**

- Modify: `packages/nexum-protocol/src/index.ts`
- Test: `packages/nexum-protocol/test/protocol.test.ts`
- Test: `packages/nexum-protocol/test/function-calling.test.ts`
- Modify: `openspec/changes/function-calling-tools/specs/function-calling-tools/spec.md`

- [ ] **Step 1: Write failing protocol tests**

添加测试覆盖：ToolDefinition、ToolGroup、Invocation、SuccessResult、FailureResult、Citation 的 JSON 序列化；`safety`、`source`、`version` 和 JSON Schema 必填字段；未知安全等级和缺失 Tool ID 被拒绝。

```ts
test("Function Calling contracts serialize a Tool Group without runtime objects", () => {
  const group = createFixtureToolGroup()
  expect(JSON.parse(JSON.stringify(group))).toEqual(group)
  expect(group.tools[0]?.safety).toBe("readonly")
})

test("Function Calling failure results expose stable caller-safe errors", () => {
  expect(createToolFailure("tool_unavailable", "工具不可用")).toEqual({
    status: "failed",
    error: { code: "tool_unavailable", message: "工具不可用" },
  })
})
```

- [ ] **Step 2: Run the focused tests and verify they fail**

Run: `bun test test/function-calling.test.ts` from `packages/nexum-protocol`.

Expected: FAIL because the protocol contracts and constructors do not exist.

- [ ] **Step 3: Implement the protocol contracts**

在 `packages/nexum-protocol/src/index.ts` 增加协议类型和稳定错误码，至少包括：

```ts
export type NexumToolSafety = "readonly" | "write" | "execute"
export type NexumToolSource = "builtin" | "local_function" | "mcp" | "plugin"
export type NexumToolDefinition = { id: string; version: string; groupID: string; description: string; inputSchema: JsonObject; outputSchema: JsonObject; safety: NexumToolSafety; source: NexumToolSource }
export type NexumToolGroup = { id: string; version: string; name: string; description: string; safety: NexumToolSafety; tools: readonly NexumToolDefinition[]; requiredCapabilities?: readonly string[] }
export type NexumToolInvocation = { invocationID: string; toolID: string; sessionID?: string; input: JsonObject; requestID?: string; traceID?: string }
export type NexumToolResult = NexumToolSuccessResult | NexumToolFailureResult
```

类型必须只包含 JSON 可序列化字段，不引用函数、Request、AbortController、文件句柄、数据库连接或 Agent 内部对象。

- [ ] **Step 4: Run focused protocol tests**

Run: `bun test test/function-calling.test.ts` and `bun run typecheck` from `packages/nexum-protocol`.

Expected: all focused tests pass and the package typecheck succeeds.

- [ ] **Step 5: Commit**

```bash
git add packages/nexum-protocol/src/index.ts packages/nexum-protocol/test openspec/changes/function-calling-tools/specs/function-calling-tools/spec.md
git commit -m "✨ feat(protocol): 增加 Function Calling 契约

定义可序列化的 Tool、Tool Group、调用、结果和稳定错误，让预制工具可以脱离具体 Agent 实现复用。

Refs: OpenSpec function-calling-tools task T1
```

## Task 2: Decoupled Function Calling Package and Registry

**Files:**

- Create: `packages/nexum-function-calling/package.json`
- Create: `packages/nexum-function-calling/tsconfig.json`
- Create: `packages/nexum-function-calling/src/index.ts`
- Create: `packages/nexum-function-calling/src/registry.ts`
- Create: `packages/nexum-function-calling/src/ports.ts`
- Create: `packages/nexum-function-calling/test/registry.test.ts`
- Modify: `packages/nexum-application/src/local-tools.ts`
- Modify: `packages/nexum-application/src/session-tool-runtime.ts`

- [ ] **Step 1: Write failing Registry tests**

覆盖默认空 Catalog、单个 Tool 注册、Group 注册、重复 ID 冲突、未注册调用拒绝、缺失 capability port 拒绝，以及 Session A 的注册不会影响 Session B。

```ts
test("new registry does not inject tools by default", () => {
  expect(createNexumToolRegistry().definitions()).toEqual([])
})

test("registry composes a selected Tool Group", () => {
  const registry = createNexumToolRegistry()
  registry.registerGroup(csvTools)
  expect(registry.definitions().map((tool) => tool.id)).toEqual(["csv_inspect", "csv_sample", "csv_query", "csv_aggregate"])
})
```

- [ ] **Step 2: Run focused Registry tests and verify RED**

Run: `bun test test/registry.test.ts` from `packages/nexum-function-calling`.

Expected: FAIL because the package and Registry do not exist.

- [ ] **Step 3: Implement the internal package boundary**

新包只能依赖 `@nexum/protocol` 和必要的类型工具；不得依赖 Agent Loop、ChatSurface、Server、具体 HTTP 客户端、文件系统实现或模型 SDK。实现：

```ts
export type NexumToolExecutor = (invocation: NexumToolInvocation) => Promise<NexumToolResult>
export type NexumToolRegistration = { definition: NexumToolDefinition; execute: NexumToolExecutor; capabilities?: readonly string[] }
export type NexumToolRegistry = { registerTool(...); registerGroup(...); definitions(): readonly NexumToolDefinition[]; execute(...): Promise<NexumToolResult> }
```

Registry 必须按 Tool ID 拒绝冲突，按显式注册顺序输出稳定目录，并在执行前验证 Tool 是否属于当前 Registry 和 Session scope。

- [ ] **Step 4: Bridge the Registry into the existing Session Tool Runtime**

在 Application 中增加显式 `registerTool`/`registerToolGroup` 适配，而不是修改默认 global tool 列表。确保未传入 Function Calling registrations 时，现有 Session Tool Catalog 完全不变。

- [ ] **Step 5: Run package and Application tests**

Run: `bun test` from `packages/nexum-function-calling` and `bun test test/attachment-resource-tool.test.ts` from `packages/nexum-application`.

Expected: new Registry tests pass; existing attachment tool tests remain green.

- [ ] **Step 6: Commit**

```bash
git add packages/nexum-function-calling packages/nexum-application/src/local-tools.ts packages/nexum-application/src/session-tool-runtime.ts
git commit -m "✨ feat(tools): 创建解耦的 Function Calling Registry

新增可显式注册 Tool 和 Tool Group 的内部工具包，并保持 Runtime 默认不注入任何预制工具。

Refs: OpenSpec function-calling-tools task T2
```

## Task 3: Attachment Limits and Upload Compatibility

**Files:**

- Modify: `packages/nexum-server/src/attachment-resource.ts`
- Modify: `packages/nexum-server/src/index.ts`
- Modify: `packages/nexum-chat-surface/src/attachment-context.ts`
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`
- Modify: `packages/nexum-chat-surface/src/i18n.ts`
- Modify: `packages/nexum-surface-adapter/src/index.ts`
- Test: `packages/nexum-server/test/attachment-resource.test.ts`
- Test: `packages/nexum-server/test/attachment-resource-api.test.ts`
- Test: `packages/nexum-chat-surface/test/attachment-context.test.ts`
- Test: `packages/nexum-chat-surface/test/chat-file-context.test.ts`
- Test: `packages/nexum-surface-adapter/test/default-adapter.test.ts`

- [ ] **Step 1: Add RED boundary tests**

添加 100 MiB、100 MiB+1、10 个附件、11 个附件、256 MiB 总量和中文文件名幂等上传测试；添加 UI 摘要使用 256 MiB 批次上限而不是硬编码 20 MB 的测试。

- [ ] **Step 2: Run focused tests and verify failures**

Run the affected tests from `packages/nexum-server`, `packages/nexum-chat-surface` and `packages/nexum-surface-adapter`.

Expected: current 512 MiB/15-file limits and hardcoded 20 MB copy cause the new assertions to fail; Chinese filenames reproduce the Fetch header error.

- [ ] **Step 3: Change the resource and batch constants**

统一设置：资源单文件默认 100 MiB、ChatSurface 10 个文件、批次总量 256 MiB；Server resource reference validation同步使用 10 个资源。图片保持 20 MiB，内联阈值保持 64 KiB/8,000 Token。

- [ ] **Step 4: Make idempotency keys ASCII-safe**

在 `uploadAttachmentResource` 中对文件名编码后再拼接幂等键，保持同一 Session、文件名、大小和修改时间的稳定性；增加测试断言发送给 Fetch 的 Header 只包含 ASCII 字符。

- [ ] **Step 5: Replace the stale attachment summary**

将所有语言的 `attachmentSummary` 改为接收 `limit` 插值，在 ChatSurface 中传入 `formatAttachmentBytes(ATTACHMENT_BATCH_MAX_BYTES)`；不要把图片 20 MiB 写到总量文案中。

- [ ] **Step 6: Run focused tests and commit**

Run all affected package tests and typechecks. Commit:

```bash
git add packages/nexum-server packages/nexum-chat-surface packages/nexum-surface-adapter
git commit -m "🐛 fix(attachment): 统一 100 MiB 限制并修复中文文件名上传

将资源和批次边界同步到产品约定，修复中文文件名导致的 Header 编码失败，并移除过期的 20 MB 总量文案。

Refs: OpenSpec function-calling-tools task T3
```

## Task 4: CSV Streaming Data Source

**Files:**

- Create: `packages/nexum-server/src/csv-data-source.ts`
- Create: `packages/nexum-server/src/csv-stream.ts`
- Modify: `packages/nexum-server/src/attachment-resource.ts`
- Modify: `packages/nexum-server/src/index.ts`
- Test: `packages/nexum-server/test/csv-data-source.test.ts`
- Test: `packages/nexum-server/test/attachment-resource.test.ts`

- [ ] **Step 1: Write RED tests for CSV behavior**

覆盖 UTF-8/中文 CSV、引号和换行字段、Schema 类型推断、前 N 行抽样、选列、等值/数值过滤、游标分页、COUNT/SUM/AVG/MIN/MAX、无效列、外部 Session、超时和返回字节边界。

- [ ] **Step 2: Run the focused CSV tests and verify RED**

Run: `bun test test/csv-data-source.test.ts` from `packages/nexum-server`.

Expected: FAIL because no streaming data source exists.

- [ ] **Step 3: Implement bounded CSV scanning**

实现只依赖 `AttachmentResourceStore`/抽象资源读取能力的 CSV DataSource：先读取表头和有限样本，再以流式行解析执行操作；每个请求接受 `maxRows`、`maxChars`、`timeoutMs` 和 `AbortSignal`，不把整个 CSV 转为数组。

- [ ] **Step 4: Implement safe cursors and aggregation**

游标必须绑定 `sessionID`、`attachmentID`、查询摘要和下一行位置；跨资源或篡改游标拒绝。聚合限制最大分组数和输出大小，结果包含来源行号与附件 ID。

- [ ] **Step 5: Integrate CSV metadata into resource lifecycle**

CSV ready 解析只保存 Manifest、Schema、有限样本和可恢复索引，不把完整 CSV 内容写入 Prompt。非 CSV 附件继续使用现有通用解析和 bounded search/read。

- [ ] **Step 6: Run CSV and server tests**

Run: `bun test test/csv-data-source.test.ts test/attachment-resource.test.ts test/attachment-resource-api.test.ts` and `bun run typecheck` from `packages/nexum-server`.

- [ ] **Step 7: Commit**

```bash
git add packages/nexum-server/src/csv-data-source.ts packages/nexum-server/src/csv-stream.ts packages/nexum-server/src/attachment-resource.ts packages/nexum-server/src/index.ts packages/nexum-server/test
git commit -m "✨ feat(server): 增加有界 CSV 数据源查询

以流式扫描支持 CSV Schema、抽样、过滤、分页和聚合，避免把大文件完整载入内存或模型上下文。

Refs: OpenSpec function-calling-tools task T4
```

## Task 5: Prebuilt Attachment and CSV Tool Groups

**Files:**

- Create: `packages/nexum-function-calling/src/attachment.ts`
- Create: `packages/nexum-function-calling/src/csv.ts`
- Create: `packages/nexum-function-calling/src/json.ts`
- Create: `packages/nexum-function-calling/src/document.ts`
- Test: `packages/nexum-function-calling/test/attachment-tools.test.ts`
- Test: `packages/nexum-function-calling/test/csv-tools.test.ts`

- [ ] **Step 1: Write RED Tool tests**

测试 Tool definition 的 ID、Group、安全等级、输入 Schema；验证每个 Tool 只调用抽象 Port，并验证结果带来源元数据和有界字段。

- [ ] **Step 2: Implement attachment and CSV abstract Ports**

定义 `AttachmentDataSource`、`CsvDataSource`、`JsonDataSource` 和 `DocumentDataSource` 的最小抽象接口；Tool 不导入 Server 具体实现。

- [ ] **Step 3: Implement `attachment.readonly`**

导出 `attachment_list`、`attachment_status`、`attachment_search`、`attachment_read`，所有读取参数都包含资源引用而不是绝对路径；通过 Port 执行并透传稳定结果。

- [ ] **Step 4: Implement `dataset.csv`**

导出 `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate`；输入使用结构化 filters、columns、limit、cursor 和 aggregate measures，不接受任意 SQL 字符串。

- [ ] **Step 5: Implement JSON and document read-only Groups**

导出 `dataset.json` 和 `document.readonly` 的协议定义与抽象 Port 绑定；没有具体能力 Port 时保持 unavailable，不伪造成功结果。

- [ ] **Step 6: Run focused Tool tests**

Run: `bun test` from `packages/nexum-function-calling` and `bun run typecheck` from the same package.

- [ ] **Step 7: Commit**

```bash
git add packages/nexum-function-calling
git commit -m "✨ feat(tools): 提供附件和 CSV 预制 Tool Group

通过抽象数据源提供附件只读、CSV 查询、JSON 查询和文档读取工具，工具本身不依赖 Agent 或具体存储。

Refs: OpenSpec function-calling-tools task T5
```

## Task 6: Workspace, Git, Browser and Web Tool Modules

**Files:**

- Create: `packages/nexum-function-calling/src/workspace.ts`
- Create: `packages/nexum-function-calling/src/git.ts`
- Create: `packages/nexum-function-calling/src/browser.ts`
- Create: `packages/nexum-function-calling/src/web.ts`
- Create: `packages/nexum-function-calling/src/shell.ts`
- Create: `packages/nexum-function-calling/src/orchestration.ts`
- Test: `packages/nexum-function-calling/test/group-safety.test.ts`

- [ ] **Step 1: Write RED group safety tests**

验证只读 Group 不携带 write/execute Tool；`workspace.write`、`git.write`、`shell`、`orchestration` 的 safety 和 required capabilities 明确；不注册高风险 Group 时 catalog 不包含其 Tool。

- [ ] **Step 2: Implement read-only group definitions**

实现 workspace、git、browser 和 web 的协议定义与抽象 Port，不直接访问真实 Host 或网络。

- [ ] **Step 3: Implement explicitly authorized high-risk groups**

提供 workspace write、git write、shell 和 orchestration 的 Group 工厂，但为其标记 `write`/`execute` 并要求显式 capability；未提供授权 Port 时执行返回稳定 unavailable。

- [ ] **Step 4: Run safety tests and commit**

Run: `bun test test/group-safety.test.ts` and `bun run typecheck` from `packages/nexum-function-calling`.

```bash
git add packages/nexum-function-calling/src packages/nexum-function-calling/test
git commit -m "✨ feat(tools): 增加分组只读和高风险 Tool 定义

补齐工作区、Git、浏览器、Web、Shell 和编排 Group，并让写入与执行能力保持显式授权。

Refs: OpenSpec function-calling-tools task T6
```

## Task 7: Public Subpath Build and Multilingual Documentation

**Files:**

- Modify: `script/nexum-package.ts`
- Modify: `script/build-nexum.ts`
- Modify: `script/verify-nexum.ts`
- Modify: `script/verify-nexum-docs.ts`
- Create/Modify: `packages/nexum-function-calling/README*.md`
- Modify: root and relevant package multilingual README files
- Modify: `openspec/specs/attachment-context/spec.md`
- Modify: `openspec/specs/attachment-resource/spec.md`
- Modify: `openspec/specs/session-tool-runtime/spec.md`
- Modify: `openspec/specs/package-publishing/spec.md`

- [ ] **Step 1: Write RED export verification**

扩展验证脚本，要求 `nexum-ai/function-calling`、`/attachment`、`/csv`、`/json`、`/document`、`/workspace`、`/git`、`/browser`、`/web` 的 JS 和 `.d.ts` exports 指向 `dist`；验证 manifest 不暴露 `@nexum/*`。

- [ ] **Step 2: Register all public entries**

在现有 public entry map 中登记内部源码入口和输出名；构建产物进入单一 `nexum-ai` tarball，workspace 包仍为 private。

- [ ] **Step 3: Add consumer import tests**

运行构建、打包和临时 consumer import，验证每个 Function Calling subpath 运行时和类型解析成功，且工具导入不会自动改变 Runtime Catalog。

- [ ] **Step 4: Update multilingual docs**

说明：Subpath 导入、Tool/Group 手动注入、默认空 Catalog、100 MiB/10 个/256 MiB 限制、CSV 查询边界和高风险工具授权。同步根 README、function-calling README、Protocol/Application/Server/ChatSurface 相关语言版本。

- [ ] **Step 5: Run docs and release verification**

Run: `bun run build:packages`, `bun run verify:nexum`, `bun run verify:docs` and `git diff --check`.

- [ ] **Step 6: Commit**

```bash
git add script packages/nexum-function-calling/README*.md README*.md packages/*/README*.md openspec/specs
git commit -m "📝 docs(build): 暴露 Function Calling Subpath 并同步限制

让工具模块随单一 nexum-ai 包构建导出，并同步协议、附件边界、CSV 查询和多语言使用文档。

Refs: OpenSpec function-calling-tools task T7
```

## Task 8: Final Verification, Review and Archive

**Files:**

- Create: `docs/superpowers/reviews/2026-12-25-function-calling-tools-audit.md`
- Modify: `openspec/changes/function-calling-tools/tasks.md`

- [ ] **Step 1: Run focused package tests**

Run from each package directory: `bun test` for `nexum-protocol`, `nexum-function-calling`, `nexum-application`, `nexum-server`, `nexum-surface-adapter` and the attachment-focused ChatSurface tests.

- [ ] **Step 2: Run repository checks**

Run from the repository root: `bun run check`, `bun run verify:nexum`, `bun run verify:docs`, `git diff --check`.

- [ ] **Step 3: Run OpenSpec checks**

Run: `bunx openspec validate function-calling-tools --strict`; verify every task checkbox is complete and the main specs contain the archived behavior.

- [ ] **Step 4: Perform code and boundary review**

检查 Function Calling 包没有 Agent/UI/HTTP/具体存储依赖；检查 Tool 默认 Catalog 为空；检查 Session/attachment ID 隔离、结果上限、错误稳定性、幂等和取消语义；记录 code-review、backend-reliability、frontend-interaction 和 package-publishing 证据。

- [ ] **Step 5: Write the final audit and archive**

记录完成任务、测试结果、已知仓库基线问题和发布入口验证；将 OpenSpec change archive 到日期目录，更新主 specs，并验证 `develop` 最终工作区干净。

- [ ] **Step 6: Commit and merge each completed task into `develop`**

每个 task 分支必须通过 per-task audit 后提交，再用 `--no-ff` 合并回 `develop`，完成 ancestry、worktree clean 和 branch cleanup 检查。最后保持当前 checkout 在 `develop`。
