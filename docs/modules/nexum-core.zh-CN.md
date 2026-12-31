# `nexum-ai/core`

[English](nexum-core.md) · 简体中文 · [日本語](nexum-core.ja-JP.md) · [한국어](nexum-core.ko-KR.md) · [Español](nexum-core.es.md) · [Português (Brasil)](nexum-core.pt-BR.md) · [繁體中文](nexum-core.zh-TW.md)

源码模块：`@nexum/core`。用户安装唯一公共包 `nexum-ai` 后，从 `nexum-ai/core` 导入类型和端口。

状态：现状基线

权威来源：[`packages/nexum-core/src/index.ts`](../../packages/nexum-core/src/index.ts)、[`packages/nexum-core/README.md`](../../packages/nexum-core/README.md)

最后核对：2026-12-29

## 职责

`@nexum/core` 是 UI 无关的 Coding Agent 核心。它定义模型、工具、权限、Question、Session、Context、Memory、Skill、Runtime 等领域端口和业务规则，承载 Coding Loop、Function Calling、上下文压缩与恢复。

Core 不依赖 HTTP、具体 UI、文件格式或外部模型供应商。外层通过端口注入适配器，Server/Application 再把 Core 结果映射为 Protocol 和事件。

## 公开 API

入口 [`src/index.ts`](../../packages/nexum-core/src/index.ts) 导出或汇聚：

- Model：`ModelPort`、`ModelPrompt`、`ModelChunk`、`ModelToolCall`。
- Tools/Permission：`ToolPort`、`ToolRequest`、`ToolResult`、`PermissionPort`、`PermissionEffect`。
- Session：`SessionRecord`、`SessionStore`、`NexumSessionService` 及稳定错误类型。
- Runtime：Runtime、Memory、Host、MCP、Context 和 EventSink 端口。
- Browser Runtime：`NexumBrowserController`、`NexumBrowserBackend`、`NexumBrowserAdapterRegistry`、Observation revision、权限策略、Artifact 引用和 Browser Event 投影。
- Skill/Role Prompt：Skill 注册、调用和角色提示存储契约。

实现文件按能力拆分在 [`src/model.ts`](../../packages/nexum-core/src/model.ts)、[`src/tools.ts`](../../packages/nexum-core/src/tools.ts)、[`src/permission.ts`](../../packages/nexum-core/src/permission.ts)、[`src/context.ts`](../../packages/nexum-core/src/context.ts)、[`src/runtime.ts`](../../packages/nexum-core/src/runtime.ts) 和 [`src/skill-registry.ts`](../../packages/nexum-core/src/skill-registry.ts)。

| API                                   | 关键参数                                               | 作用                                                  |
| ------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| `ModelPort.prompt(input)`             | `sessionID`、`text`、`messages`、`tools`、`signal`     | 向模型提交一次生成请求并返回异步增量                  |
| `NexumCodingLoop.run(input)`          | `sessionID`、`text`                                    | 执行一次用户任务，自动处理工具、权限、Question 和事件 |
| `NexumSessionService.create(input)`   | `directory`、`name?`                                   | 创建绑定工作目录的 Session                            |
| `ToolPort.execute(request)`           | `sessionID`、`toolName`、`action`、`resource`、`input` | 执行已通过权限判断的工具请求                          |
| `createNexumToolResolverChain` | `NexumToolResolver` list (`resolverID`, optional `priority`, `resolve(context)`) | Resolve isolated per-request Tool bindings from Session and attachment metadata; also exported from `nexum-ai/core/tools` |
| `NexumRolePromptStore.update(prompt)` | `prompt`                                               | 更新 Runtime 级默认角色提示词                         |

`ModelPrompt.messages` 是模型可见的消息列表；一般由 Coding Loop 组合历史、角色提示词、Skill 和项目上下文，普通使用者不需要手动维护。用户本轮输入使用 `NexumCodingLoopInput.text`，不是角色提示词字段。

## 端口与运行边界

### Browser Runtime

Core 只定义厂商无关的 BrowserPort/Controller，不导入 Playwright。Browser Session 绑定当前 Nexum Session owner 和 workspace；动作必须携带最近一次 `browser_snapshot` 返回的 `observationID` 与 `revision`，页面刷新后旧引用会稳定返回 `browser_observation_stale`。

`@nexum/integrations` 提供 `createPlaywrightBrowserBackend({ headed })`：`headed: false` 是默认的 headless 调试模式，`headed: true` 打开可见 Chromium。两者都使用同一套 snapshot → action → snapshot 协议；Console、Network failure、DOM、Accessibility 和 Screenshot 只通过诊断事件或 `browser://...` Artifact 引用回传，不把大内容放进普通事件。

Browser Contract 还统一定义了 `browser.console.read`、`browser.network.read`、
`browser.request` 和 `browser.auth.login` 能力。Console/Network 结果有界并脱敏；受控
Request 只允许 HTTP(S) 固定方法，body 上限 64 KiB、超时上限 30 秒且禁止敏感 Header；
Login 只携带 `credentialRef`，不把密码、Cookie、Storage 或 Token 放入模型可见输入。
这些能力仍由 Controller 的 ownership、Permission、stale observation、响应上限和
Artifact 边界统一执行，Provider 不得绕过 Core。

Application 可选注入 Browser Runtime，随后 Session Tool catalog 会出现基础 Browser Tool；
当 Adapter 同时声明导航和观察能力时，还会出现 `browser_inspect_batch`。该批处理入口由
Core 调度器按有限预算分批执行 URL 的 `navigate -> observe`，并返回逐项状态；点击、填写、
按键、登录和请求等依赖动态页面状态的操作仍保持单步执行。Codex/Claude 等外部 CLI 只需
实现 JSON Tool contract，不需要依赖 Playwright 类型。

Browser 默认关闭。需要多个 Provider 时由 Application 注册 `NexumBrowserAdapterRegistry`，通过 `adapterSelection` 显式选择 `normalized` Adapter；未配置 Adapter 时不创建 Browser 或 MCP 副作用。需要供应商专用能力时使用 Application 的 MCP Passthrough，而不是把专用语义塞进 Core。详见 [`Browser Runtime`](../capabilities/browser.zh-CN.md)。

标准化 Provider 的具体实现位于 Integrations：`chrome-devtools`、
`browser-use-mcp` 和 `browserbase` 都必须显式选择，不提供隐式 fallback。未知 MCP
工具保持 Passthrough 身份，不能通过工具名或 schema 相似度自动推断为 Browser Contract。
MCP-backed Adapter 只依赖 Application 注入的 `McpPort`；Core 不创建 MCP Registry，
也不把任意 MCP Tool 自动转换成 `browser_*`。

```ts
const backend = createPlaywrightBrowserBackend({ headed: false })
const runtime = createNexumApplicationBrowserRuntime({ backend })
```

调试流程应保持：先 snapshot，使用结构化 element ref 执行动作，再 snapshot 验证页面变化。远程 CDP/Headless Backend 通过可替换 Transport 接入，不能因为远程不可用而静默回退到本地 Chromium。

一次 Coding Loop 由 Model 产生增量；Core 根据增量决定输出文本、执行工具、请求 Permission/Question 或完成运行。工具只有在权限结果允许后才能执行；工作目录和 Session 隔离由 Host/Directory 端口配合校验。

| 端口                              | 责任                               | 典型适配器                                    |
| --------------------------------- | ---------------------------------- | --------------------------------------------- |
| `ModelPort`                       | 生成文本、推理和工具调用增量       | `@nexum/integrations` OpenAI-compatible Model |
| `ToolPort`                        | 执行已经通过权限判断的工具         | Application Tool Registry                     |
| `PermissionPort`                  | 返回 allow/deny/ask 并观察待审批项 | Application Permission Broker                 |
| `SessionStore`/`MessageStore`     | 保存 Session 与消息                | `@nexum/persistence`                          |
| `HostPort`/`MemoryPort`/`McpPort` | 文件、上下文记忆和 MCP 外部能力    | `@nexum/integrations` 或 Persistence          |

## 能力映射

- Session 状态和运行错误：[`docs/capabilities/session.md`](../capabilities/session.zh-CN.md)。
- Permission、Question、工具审批：[`docs/ui/permission.md`](../ui/permission.zh-CN.md)、[`docs/ui/question.md`](../ui/question.zh-CN.md)。
- 上下文预算和压缩：[`docs/capabilities/context-and-history.md`](../capabilities/context-and-history.zh-CN.md)。
- Model、Skill、Runtime：[`docs/capabilities/model-runtime.md`](../capabilities/model-runtime.zh-CN.md)、[`docs/capabilities/skills.md`](../capabilities/skills.zh-CN.md)。
- 对外 HTTP/SSE 映射：[`apis/nexum.md`](../../apis/nexum.zh-CN.md)。

## 依赖边界

Core 是领域层，不依赖 Persistence、Application、Server、Client 或任何 UI 包。Application 负责组合 Core 端口；Integrations 和 Persistence 分别提供外部系统与存储适配。

## Agent Fleet 合成性能门禁

Core 提供隔离的 FakeAdapter/Fake Inbox workload，不创建真实 Session、不读取凭证，也不启动外部 Provider。默认门禁覆盖 4 个 Workspace、每个 Workspace 4 个 Session，并输出事件发布、Store 通知、无变化通知、无效事件、无效唤醒、重复消费、耗时和每 Chat 常驻内存。

```bash
bun run --cwd packages/nexum-core test test/agent-fleet-performance.test.ts
bun run --cwd packages/nexum-core perf:fleet
```

`perf:fleet` 只输出一行 JSON：`PASS` 对应退出码 `0`，阈值超限为 `FAIL(1)`，关键指标缺失为 `INCOMPLETE(2)`。CI 在事件、Inbox、调度或 SSE 热路径变更时应运行该命令，并将 JSON 作为构建产物保存；缺失指标绝不能被当作 PASS。

## 修改同步清单

- 修改端口或稳定错误码：同步 [`@nexum/protocol`](nexum-protocol.zh-CN.md)、API 文档和 Application 适配器。
- 修改 Loop/Permission/Question/Context：同步对应能力/UI 文档和 Core 测试。
- 修改依赖方向：同步 [`docs/architecture/module-boundaries.md`](../architecture/module-boundaries.zh-CN.md) 并运行边界测试。

## 1.4.0 新增与变更能力

- **统一错误契约**：导出 `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` 及 `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（30 个错误码，含 `NEXUM_MODEL_NETWORK_ERROR` 与兜底 `NEXUM_INTERNAL_ERROR`）。诊断字段走白名单，不含凭据、Prompt 或原始堆栈。
- **GoalRun 与监督器**：`decideNexumGoalSupervisor`、`createNexumGoalCriteria`、`replayNexumGoalRun` 支撑持久化 `GoalRun`。通过 `goal.started`、`goal.criteria.frozen`、`goal.evidence.recorded`、`goal.decision` 冻结目标与验收条件，只接纳验证边界的证据；决策包括 `continue`、`recover`、`completed`、`blocked`、`cancelled`、`needs_attention`（默认无进展阈值 3）。只有验证通过、证据非空且全部冻结条件通过才算验收完成。
- **Browser 基础能力**：导出 `createNexumBrowserAdapterRegistry`、`createNexumBrowserBatchScheduler`、`NEXUM_BROWSER_BATCH_DEFAULTS`。`browser_inspect_batch` 分批执行独立 URL 的 `navigate -> observe`（默认每批 2 项、6 秒、`maxActionsPerBatch` 8、重试 1 次）；状态型操作保持单步并校验 `observationID`/`revision`。
- **权限与目标边界**：全局 `{ action: "*", resource: "*", effect: "allow" }` 规则直接放行危险工具，不再降级为 `ask`，显式 `deny` 仍优先。无持久化 Goal 的普通问答不进入目标循环；计划确认后直接推进执行，OS/Host/Sandbox 硬边界不变。

[Browser Runtime](../capabilities/browser.zh-CN.md)
