# `nexum-ai/application`

[English](nexum-application.md) · 简体中文 · [日本語](nexum-application.ja-JP.md) · [한국어](nexum-application.ko-KR.md) · [Español](nexum-application.es.md) · [Português (Brasil)](nexum-application.pt-BR.md) · [繁體中文](nexum-application.zh-TW.md)

源码模块：`@nexum/application`。用户安装唯一公共包 `nexum-ai` 后，从 `nexum-ai/application` 导入。

状态：现状基线

权威来源：[`packages/nexum-application/src/index.ts`](../../packages/nexum-application/src/index.ts)、[`packages/nexum-application/README.md`](../../packages/nexum-application/README.md)

最后核对：2026-12-29

## 职责

`@nexum/application` 是 Nexum 的应用编排层。它把 Core 端口、Persistence Store 和 Integrations Adapter 组合成可运行的 Runtime，并提供 Skill Registry、Tool Registry、Question Port、Permission Broker、Configured Coding Loop 和 Event Hub 的应用级构造器。

Application 不定义通用存储格式，也不直接处理 HTTP/UI。替换模型、Host 或文件 Store 时，应替换端口实现，而不是把适配逻辑复制到编排层。

它通过 Server 映射为 [`apis/nexum.md`](../../apis/nexum.zh-CN.md) 中的 HTTP/SSE 能力；Application 本身不是公共 HTTP API。

## 公开 API

入口 [`src/index.ts`](../../packages/nexum-application/src/index.ts) 主要导出：

- `createEmbeddedRuntime(options)`：使用内存/显式注入组件，适合嵌入和单元测试。
- `createLocalRuntime(options)`：使用文件 Store，适合本地服务和可恢复运行。
- `createDefaultRuntime`：`createLocalRuntime` 的别名。
- `createNexumQuestionPort`、`createNexumSkillRegistry`、`createNexumToolRegistry`、`createNexumConfiguredCodingLoop`。
- `createNexumSessionToolRuntime`：把 Skill Tool 声明解析为当前 Session 的懒加载 Tool catalog。
- `NexumRuntime.registerToolResolver` / `NexumRuntimeOptions.toolResolvers`：按附件元数据在每次模型请求前注册并解析 `NexumToolResolver` 的懒加载 Tool binding（预制 Factory 需配置 `dataSource`；宿主全局内置工具同名时优先于 Function Calling Group/Resolver 工具）。
- `createNexumEventHub` 及相关 Event 类型。

```ts
import { createLocalRuntime } from "nexum-ai/application"

const runtime = createLocalRuntime({ dataDirectory: ".nexum" })
const session = await runtime.sessionService.create({ directory: process.cwd() })
await runtime.close()
```

`createEmbeddedRuntime` 会组合 Session、Model、Permission、Question、Skill、Tool、Host、Memory、Event Hub 和 Coding Loop；`createLocalRuntime` 在此基础上把各 Store 指向数据目录。

### Runtime 创建器

| API                               | 参数                  | 返回值                         | 适用场景                       |
| --------------------------------- | --------------------- | ------------------------------ | ------------------------------ |
| `createEmbeddedRuntime(options?)` | `NexumRuntimeOptions` | `NexumDefaultRuntime`          | 内存运行、嵌入宿主和一次性任务 |
| `createLocalRuntime(options?)`    | `NexumRuntimeOptions` | `NexumDefaultRuntime`          | 文件持久化的本地应用           |
| `createSqliteRuntime(options?)`   | `NexumRuntimeOptions` | `Promise<NexumDefaultRuntime>` | SQLite 事务和重启恢复          |

### `NexumRuntimeOptions` 常用参数

| 参数             | 类型                    | 必填 | 说明                                                          |
| ---------------- | ----------------------- | ---- | ------------------------------------------------------------- |
| `model`          | `ModelPort`             | 否   | 注入自定义模型；省略时使用 `modelConfig` 创建默认模型适配器   |
| `modelConfig`    | `NexumModelConfigStore` | 否   | 保存和读取模型配置                                            |
| `rolePrompt`     | `NexumRolePromptStore`  | 否   | Runtime 级角色提示词；每次模型调用前临时注入为 system message |
| `rolePromptFile` | `string`                | 否   | 使用文件保存角色提示词                                        |
| `dataDirectory`  | `string`                | 否   | File Persistence 的数据目录                                   |
| `databasePath`   | `string`                | 否   | SQLite Persistence 的数据库路径                               |
| `host`           | `HostPort`              | 否   | 文件、Shell 等宿主能力                                        |
| `sandbox`        | `NexumSandboxOptions`   | 否   | 宿主能力的安全边界                                            |
| `skillRoot`      | `string`                | 否   | Skill 受控存储根目录；省略时默认为用户家目录，显式值必须是绝对路径 |
| `builtins`       | `{ name, path }[]`      | 否   | 启动时复制到 `.nexum/skills` 的内置 Skill 源目录               |
| `skillToolProviders` | `NexumSkillToolProvider[]` | 否 | 宿主注册的 local、MCP、HTTP 或其他 Skill Tool Provider |
| `mcp`            | `McpPort`               | 否   | 注入 MCP 外部能力                                             |
| `browser`        | `NexumApplicationBrowserRuntimeOptions` | 否 | 按宿主选择的 Adapter 注入可选 Browser Runtime；未配置时没有 Browser 副作用 |
| `loopHooks`      | `NexumLoopHookPort`     | 否   | 宿主 Loop Hook（类型从 `nexum-ai/core` 导出），在 Plugin Hook 前执行并拼接 `runtimeMessages`（Plugin 在前、宿主在后），先于动态 Tool 目录解析 |
| `persistence`    | `NexumPersistence`      | 否   | 完整替换默认存储组合                                          |

Runtime 创建后最常用的成员是 `sessionService`、`codingLoop`、`sessionToolRuntime`、`rolePrompt`、`permissionBroker`、`questionPort`、`eventHub` 和 `messageStore`。普通用户通常只需要选择一个 Runtime 创建器，再调用 `sessionService.create()` 和 `codingLoop.run()`。

### Browser Runtime

`browser` 是显式 opt-in 的 Application 能力。宿主把一个或多个
`NexumBrowserAdapter` 放进 Registry，再用 `adapterSelection` 选择一个
`normalized` Adapter；模型 Tool catalog 只包含该 Adapter 已声明的能力。标准工具
包含基础导航/动作、`browser_console_messages`、`browser_network_requests`、受控的
`browser_request`、只接受 `credentialRef` 的 `browser_login`，以及受能力门控的
`browser_inspect_batch`。后者按 URL 顺序执行 `navigate -> observe`，由 Core 批处理调度器
控制每批 2 个逻辑项、6 秒时间预算、8 个 admission cost 和每项最多 1 次额外重试；它
只在 Adapter 同时声明 `browser.navigate` 与 `browser.observe` 时进入 Tool catalog。

Application 负责把 Browser Tool 接到当前 Session 的 ToolPort、Permission、取消和
生命周期边界。删除 Session 或关闭 Runtime 会清理 owner Browser Session/Page；没有
`browser` 配置时不会创建 Browser Backend 或 MCP 连接。未适配的 MCP 能力通过显式的
`browser.passthrough` 进入原始 MCP Tool catalog，不会被 Application 自动猜测成统一
Browser Tool，也不会在 Adapter 失败时自动切换 Provider。

批处理结果逐项返回 `completed`、`failed` 或 `pending`，并保留耗时、尝试次数、观察结果
和脱敏错误。单项失败不会丢弃其他项；外部取消只保留尚未开始的项。批处理不合并点击、
填写、按键、登录或请求等状态型操作，这些操作仍使用携带最新 `observationID` 与 `revision`
的单步 Tool。

Passthrough 与 MCP-backed Normalized Adapter 共用 `NexumRuntimeOptions.mcp` 注入的同一个
MCP Registry。Passthrough 直接复用原始 `mcp__<server>__<tool>` binding；Normalized
Adapter 只在该 Registry 上做显式 Server/Tool mapping，不注册新的 MCP Server，也不
接管 OAuth、Credential Store 或连接重试。

### Session Skill Runtime

Runtime 还会使用 Core 的 `NexumSessionSkillBindingStore` Port、全局 Skill
Registry 和 Permission Port 组合 `sessionSkillRuntime`。它提供 `list`、
`enable`、`disable` 和 digest `reconcile`。`enable` 先确认全局 Skill 为
`ready`，再在目标 Session 中执行 `skill.use` 权限判断；之后每次模型请求
都会 reconcile 并自动注入已启用的 Session Skill。

这个服务不认识任何具体持久层。`createEmbeddedRuntime` 使用内存 Port，
`createLocalRuntime` 使用 File Port，`createSqliteRuntime` 使用 SQLite Port。
PostgreSQL 包当前仍是 not-ready，但保持相同的组合契约。Session Skill 状态
只属于 Session；全局 Skill 注册仍属于 Runtime，显式 `@skill` 仍只属于当前
Prompt。

## Runtime 与端口映射

| Application 组件                                   | 组合来源                        | 作用                       |
| -------------------------------------------------- | ------------------------------- | -------------------------- |
| `sessionService`、`codingLoop`                     | Core + Store + Model/Host       | Session 生命周期和运行     |
| `permissionBroker`、`questionPort`                 | Core + Interaction/Policy Store | 待处理交互和回复           |
| `skillRegistry`、`skillInvocation`、`toolRegistry` | Core + Skill/Host               | Skill/工具发现、权限和执行 |
| `sessionSkillRuntime`                          | Core binding Port + Skill Registry + Permission | Session Skill 选择、digest reconcile 和自动注入 |
| `eventHub`、`messageStore`                         | Persistence                     | 事件投递和历史消息         |
| `modelConfig`、`rolePrompt`、`modelProbe`          | Persistence + Integrations      | 模型配置、角色提示和探测   |
| `memory`、`host`、`mcp`                            | Persistence/Integrations        | 上下文记忆、目录和外部能力 |

Server 使用 Application 提供的 Runtime，再将其映射为 [`@nexum/protocol`](nexum-protocol.zh-CN.md)；UI 不应直接依赖 Application 的内部组合对象。

### 面向用户的 Subagent 委派

用户可以直接对主 Agent 发送自然语言请求，例如“请启动一个前端子代理，负责
实现登录页面并补充测试”。当 Subagent Runtime 已配置时，模型会通过 Tool
Calling 选择 `subagent` 或 `subagent_fork`：前者创建独立 child Session，后者
复制当前 Session 的历史后创建 child。Application 只负责暴露工具并校验参数，
Core 负责父子关系、并发、取消和恢复；这里没有固定关键词匹配，也不需要
`@subagent` 语法。未配置 Runtime 时，工具不会暴露，自然语言本身不能创建子代理。

## 依赖边界

Application 依赖 Core、Persistence、Integrations，不能被 Client 或 UI 反向依赖。它是运行时组装层，不拥有 HTTP 路由；完整边界见 [`docs/architecture/module-boundaries.md`](../architecture/module-boundaries.zh-CN.md)。

## 修改同步清单

- 修改 Runtime 组合或默认 Store：同步 [`@nexum/persistence`](nexum-persistence.zh-CN.md)、[`@nexum/integrations`](nexum-integrations.zh-CN.md) 和 Test POC。
- 修改应用能力构造器：同步 Server 模块文档、能力文档和对应 Application 测试。
- 修改依赖方向或端口注入：同步 [`docs/architecture/module-boundaries.md`](../architecture/module-boundaries.zh-CN.md)。

## 1.4.0 新增与变更能力

- `NexumRuntimeOptions.browser` 为显式可选配置：`browser.adapterRegistry` + `browser.adapterSelection` 选择唯一 normalized Adapter；`browser.passthrough` 按 `serverID` 和可选 `scope` 暴露原始 MCP 工具。两者共用注入的同一个 MCP Registry；只有 Adapter 声明 `browser.navigate` 与 `browser.observe` 时才暴露 `browser_inspect_batch`。
- 编排执行快照投影为 `NexumOrchestrationState`，按进度指纹去重后发布 `orchestration.task.updated`（`{ planID, task, progress }`）。失败/阻塞依赖会把后继排队任务标为 `blocked`，并附带安全的 `activity` 与 `failureCode` 摘要。
- Goal 监督恢复通过 `session.recovery.pending`（`recovery: "goal_supervisor"`，原因 `verification_incomplete`/`no_progress`/`unrecoverable_failure`）表达，可恢复时自动续跑同一 GoalRun。默认 Workbench 普通 Prompt 前不再隐式调用意图分类模型；需求编排 Plugin 保留为显式启用项。

[Browser Runtime](../capabilities/browser.zh-CN.md)
