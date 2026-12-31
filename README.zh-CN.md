# Nexum

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [文档中心](docs/README.zh-CN.md) · [快速上手](QUICKSTART.zh-CN.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**UI 无关 · 协议优先 · 可组合**

Nexum 是一个 UI 无关、协议优先、可组合的 Agent Runtime。它把 Agent 的运行语义、环境实现、应用编排、网络协议和交互 Surface 拆成清晰的模块，让同一套 Agent 能力可以被 Web、Desktop、TUI、CLI 或企业内部应用复用。

Nexum 不是绑定某个 UI 的完整聊天产品，也不是把所有能力塞进一个“大 Agent 类”。它提供可运行的默认组合，同时允许替换模型、存储、Host、MCP、协议客户端和 UI。

### 抽象是核心

每个关注点——语义、存储、模型、协议、UI——都位于可替换的端口之后。你在边界上选择实现来组合 Runtime，而不是 fork 一个框架再改。

![Nexum 实录:权限审批、Goal 模式与并行子 Agent](docs/assets/readme/goal-permission-subagents.gif)

真实工作台实录:工具调用先暂停等待人工权限审批,随后开启 Goal 模式自动放行并并行
运行两个子 Agent、回收汇总结果——全部由可嵌入的 ChatSurface 渲染。[MP4 版本](docs/assets/readme/goal-permission-subagents.mp4)。

## 亮点速览

![Nexum 子代理:主 Agent 把代码审查与冒烟测试并行委派给两个子 Session](docs/assets/readme/subagent-demo.gif)

一段录屏看全貌:主 Agent 先推理,再把两份独立工作委派给两个子
Session,实时跟踪它们的状态并回收最终结果——全部由可嵌入的
ChatSurface 渲染。[MP4 版本](docs/assets/readme/subagent-demo.mp4)。

- **为组合而生** — Core、Persistence、Integrations、Application、
  Protocol/Surface 五层架构，每层都在可替换的端口之后；替换模型、
  存储、传输或 UI 都不触碰运行时语义。见[模块怎么划分](#模块怎么划分)。
- **子代理并行委派** — 主 Agent 通过 `subagent`、`subagent_fork`、
  `subagent_collect` 把独立工作交给子 Session 并行执行;ChatSurface
  实时展示子代理状态、只读完整转录和回收结果。见[使用 Subagent 子代理](QUICKSTART.zh-CN.md#使用-subagent-子代理)。
- **会话在重启后存活** — durable 收件箱 + 有序事件日志与 SSE 游标,
  崩溃、断线、部署后从 `lastSequence` 无缝续跑。
- **Core 级权限强制** — 危险工具调用进入结构化审批协议,暂停/恢复
  执行,而不是靠提示词“自觉”。
- **工具与 Skill 按需加载** — 基于 Skill 的 Function Calling 懒加载:Session 级工具目录;MCP、HTTP、本地
  JavaScript 函数共用同一个 `NexumToolBinding` 契约;一等 Plugin 扩展包
  带生命周期 Hook,并内置需求编排 Plugin。
- **可恢复的编排生命周期** — Plugin 分析结果以校验后的计划交给 Runtime，Runtime 持久化 Run/Task/Dispatch/Outbox，创建隔离的子 Session，校验每个 `WorkerDone`，并在每个子任务结算后自动唤醒父 Session。父模型回合结束不等于目标完成；最多 8 个子任务受完成屏障约束，只有全部任务具备终态证据才可完成，重复结算、重启恢复和取消都必须幂等收敛；完成的工作默认停在 review-ready，只有显式 `integrate` 或 `cleanup` 才会改变 workspace。
- **Browser Runtime 双模式** — 可选开启 `normalized` 标准 Browser Contract 或
  MCP `passthrough` 透传，支持四种显式选择的适配器（`playwright-mcp`、
  `chrome-devtools`、`browser-use-mcp`、`browserbase`）与有界自适应的
  `browser_inspect_batch` 批量巡检，并复用同一个 MCP Registry。
- **模型自由** — HTTP 热更新运行时模型注册表;图片与文档走两段式
  多模态解析。
- **一个包,所有形态** — `npm install nexum-ai` 后,既可以把
  `ChatSurface` 嵌进你的应用,也可以用同一套 Runtime 发布 CLI、TUI
  和 HTTP/SSE 服务。

## 核心概念

Nexum 的差异化能力以具名运行时语义交付——是可以直接指认的能力,而不是实现细节:

| 概念 | 含义 |
| --- | --- |
| **基于 Skill 的 Function Calling 懒加载** | Skill 在 frontmatter 中声明所需工具;每个 Session 解析自己的工具目录,宿主 Provider 在此之前保持懒加载——模型永远看不到用不到的工具。 |
| **一等 Plugin 扩展包** | 一次 `@plugin` 激活解锁一组 Skill、Function、Workflow 与生命周期 Hook,入口模块激活后才动态加载;内置需求编排 Plugin 把需求拆解为并行子代理 Session,Plugin 模型推理流实时呈现到 UI。 |
| **Durable Inbox(持久收件箱)** | Prompt 准入先于执行落盘;崩溃、断连、部署后,Session 从有序事件日志的 `lastSequence` 恢复。 |
| **协议级权限强制** | 危险工具调用暂停运行并等待结构化决策;安全检查在 Core 层,不在提示词里。 |
| **Session 级状态** | 工具目录、Skill、Plugin、提示词都按 Session 解析——切换 Session 即切换整套能力集。 |
| **Goal Mode** | 按 Session 开启的监督式自主执行：自动处理 Permission 与 Question，持久化 GoalRun 必须凭验证证据收敛；普通问答不进入目标循环，OS/Host/沙箱硬边界始终强制。 |

## 为什么选择 Nexum

大多数 Agent 框架只给你一个聊天循环,恢复、权限、工具和 UI 集成都要自己补。Nexum 把这些能力做成了可组合的运行时语义:

| 关注点 | 常见 Agent 框架 | Nexum |
| --- | --- | --- |
| 任务中途崩溃或重启 | 内存态循环直接丢失 | durable 收件箱 + 有序事件日志,从 `lastSequence` 恢复 |
| 危险工具调用 | 依赖提示词"自觉" | Core 强制的权限策略,可暂停/恢复的审批协议 |
| 工具暴露 | 每次请求带上全部工具 | 基于 Skill 的 Function Calling 懒加载:Session 级工具目录,Provider 按需加载 |
| UI 集成 | 框架自带 UI | UI 无关协议,嵌入 `ChatSurface` 或自研 Surface |
| 切换模型 | 改代码、重新部署 | 运行时模型注册表,HTTP 热更新 |

### 为组合而生

- Core、Persistence、Integrations、Application、Protocol/Surface 五层架构,每层都在可替换的端口后面
- 协议优先:版本化的 `nexum.runtime.v1` 契约;Client 只依赖 Protocol,不依赖 Core 或 Server
- 同一套 Runtime 可以支撑 Web、Desktop、TUI、CLI 或企业内部应用

### 会话在重启后存活

- durable prompt 准入:输入先落入可恢复的 Session 收件箱,再开始执行
- 有序事件携带 SSE 游标,断线或重启后从 `lastSequence` 续传——UI 不需要从文本反推状态
- 上下文压缩产出可恢复的摘要;Permission 和 Question 请求会暂停执行,直到收到决定

![工作台中的权限审批](docs/assets/readme/zh-permission.png)

### 工具按需加载
- 附件元数据还可通过 Tool Resolver Chain 按需贡献工具：宿主显式注册 `NexumToolResolver`（`toolResolvers` 或 `runtime.registerToolResolver`），Runtime 在每次模型请求前解析当前 Session 隔离的绑定；预制 CSV/Document/Spreadsheet Factory 需配置 `dataSource`，导入包不会自动注入工具
- 默认工作区工具为 `read`/`write`/`delete`/`list`/`search`（`edit` 仅为兼容执行别名）；宿主全局内置工具同名时优先于 Function Calling Group/Resolver 工具

- Skill 在 frontmatter 中声明所需工具;宿主注册的 Provider 保持懒加载,直到某个 Session 解析自己的工具目录
- 模型只看到与当前 Session 相关的工具,Skill 声明变更在下一个模型请求即生效
- MCP、HTTP 和本地 JavaScript 函数共用同一个 `NexumToolBinding` 契约,以及同一套权限、超时和取消边界
- 一等 Plugin 扩展包把 Skill、Function、Workflow 与生命周期 Hook 组合在单个 `@plugin` 激活之后;内置需求编排 Plugin 可将需求拆解为并行子代理,Plugin 模型推理流实时呈现到 UI

![Skill 注册表:先注册校验,再进入模型上下文](docs/assets/readme/zh-skills.png)

### 模型自由

- 运行时模型注册表:通过 HTTP 热更新模型、探测能力,稳定错误码配合可配置的重试与退避
- 两段式多模态管线:视觉模型先解析图片,再交给任务模型;DOCX、PDF、CSV、XLSX 在本地解析
- 全局角色提示词与 Session 级提示词分层管理、互不覆盖

![运行时模型配置:任务模型与多模态解析模型](docs/assets/readme/zh-model.png)

### 一个包,所有形态

- 只需 `npm install nexum-ai`,通过带类型的 ESM subpath 按需导入
- 可嵌入的 `ChatSurface` 组件:容器自适应、明暗主题、CSS 变量覆盖,不绑定固定页面布局，并提供按 Session 开启的目标模式复选框；目标模式自动处理所有 Permission 和 Question，仍保留 OS/Host/Sandbox 硬边界，业务完成必须有验证证据
- CLI、TUI 和 HTTP/SSE Server 由同一套 Runtime 支撑

### Browser Runtime：双模式与批量巡检

Browser 是显式 opt-in 模块：未配置 `browser` 时，Runtime 不创建 Browser Session、Browser Tool 或额外 MCP 连接。MCP-backed Adapter 与 Passthrough 共用 Application 注入的同一个 MCP Registry。

- **`normalized` 与 `passthrough` 隔离**：`normalized` 通过 `browser.adapterRegistry` 和 `browser.adapterSelection: { adapterID, mode: "normalized" }` 显式选择适配器，只向模型暴露 Adapter 声明能力对应的 `browser_*` 工具，并过滤所选 Server 的原始 MCP 工具；`passthrough`（`browser.passthrough: { serverID, scope? }`）按 Server 与可选 scope 透传原始 `mcp__...` 工具，适合尚无标准映射或需要供应商专有能力的场景。Passthrough 调用统一按 `mcp.call` 与资源 `mcp://<server>/<tool>` 进入权限策略，并保持 Session binding 隔离。
- **四种 Normalized 适配器**：`playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`（分别对应 `nexum-ai/integrations` 的 `createPlaywrightMcpBrowserAdapter`、`createChromeDevToolsBrowserAdapter`、`createBrowserUseMcpBrowserAdapter`、`createBrowserbaseBrowserAdapter`）。Adapter 只能由宿主选择，模型不能自行切换 Provider；失败时不会静默 fallback 到其他 Provider 或本地浏览器。
- **有界诊断、请求与凭据安全登录**：Console/Network 工具返回有界脱敏摘要（最多 500 条、文本最多 8 KiB）；`browser_request` 限制 HTTP(S) 方法、body（≤64 KiB）与超时（≤30s）并脱敏 Header；`browser_login` 只接受 `credentialRef`，真实凭据在宿主凭据边界解析。Browser Session 绑定 workspace 与可选 owner Session，owner Session 删除或 Runtime 关闭时幂等清理。
- **`browser_inspect_batch` 独立页面批量巡检**：仅在显式选择的 Adapter 同时声明 `browser.navigate` 和 `browser.observe` 时进入 Tool catalog。它按顺序执行 `navigate -> observe`，由自适应批处理调度器控制批次边界（默认每批最多 2 项、6 秒时间预算、8 个 admission cost、每个失败项最多额外重试 1 次）；单次最多 32 个 URL、每个最长 2048 字符，逐项返回 `completed`/`failed`/`pending` 及整体 `completed`/`partial`/`failed`。单项失败不会丢弃其他结果，URL 用户名、密码、敏感查询参数与 Fragment 会脱敏；点击、填写、按键、登录等有状态操作仍使用携带最新 `observationID` 与 `revision` 的单步工具。

完整配置、生命周期与安全边界见 [Browser Runtime](docs/capabilities/browser.zh-CN.md)。

## 与 Pi、OpenCode、Claude Code 对比

Pi、OpenCode 和 Claude Code 都是开箱即用的终端优先编码 Agent；Nexum 则是一个**可嵌入、协议优先的 Agent Runtime**，面向需要自研 Agent 产品的团队，同时用同一套 Runtime 提供 CLI、TUI 和 ChatSurface。Nexum 的运行语义大量参考了 OpenCode，但将其封装为可替换端口而非单一产品。下表基于截至 2026 年底的公开资料，概括四者的取舍。

| 维度 | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 核心定位 | UI 无关的 Agent Runtime + 可嵌入 UI | 极简、可自扩展的 Agent Harness | 功能完整的开源编码 Agent | 打磨成熟的商业编码 Agent |
| 许可证与成本 | MIT；自带模型 Key | MIT；自带模型 Key | MIT；BYOK、本地模型或 Zen/Go | 闭源商业软件；Claude 订阅或 API 按量计费 |
| 模型支持 | 内置 9 个官方适配器和 50 个模型预设：OpenAI（Responses）、Anthropic（Messages）、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、Mistral、Gemini；支持 Provider Catalog、自定义兼容端点与 HTTP 热更新 | 15+ Provider；支持会话中切换 | 通过 Models.dev 支持 75+ Provider 及本地模型 | Anthropic Claude（API、Bedrock、Vertex） |
| 嵌入与交互形态 | HTTP/SSE 协议、`ChatSurface` Web Component、CLI/TUI | TUI、print/JSON、RPC、Node 进程内 SDK | TUI、Web/Desktop、IDE/ACP、`@opencode/client` | CLI、IDE 插件、headless `-p`、Claude Agent SDK（TS/Python） |
| 工具、MCP 与 Skill | 基于 Skill 的 Function Calling 懒加载（Session 级目录、Provider 按需加载）；MCP + OAuth；Skill；可选联网搜索/读取；一等 Plugin 扩展包（Skill + Function + Workflow + Hook + Loop Hook），支持 `@plugin` 激活与自然语言路由；内置需求编排 Plugin；Plugin 模型推理流实时呈现到 UI | 4 个默认工具（`read`/`write`/`edit`/`bash`）；TS 扩展 + Skill；内置/扩展 MCP | 完整工具集、MCP、Skill、插件 | 完整工具集、MCP、Skill、Hook、插件 |
| 子代理 | 内置 `subagent`、`subagent_fork`、`subagent_collect` 及实时 UI；需求编排 Plugin 可将需求拆解为并行子 Session，并具备持久化编排生命周期：WorkerDone 结算落盘、8 子任务完成屏障、幂等恢复与重启、每次结算后唤醒父 Session | 默认不内置，通过扩展/包安装 | 内置主 Agent + 后台子代理 | 内置子代理、fork 子代理、Agent Teams |
| 权限与恢复 | Core 强制审批；durable 收件箱 + 有序事件日志（`lastSequence`） | 默认无审批弹窗；树状 JSONL 会话（`/tree` 分支） | 权限规则、Build/Plan 模式、本地会话快照 | 细粒度权限、Hook、Worktree、`/rewind` |
| 运行时与存储 | Bun `>=1.4.4`；Memory、File、SQLite 或 PostgreSQL 端口 | Node.js；本地 JSONL 会话树 | 客户端/服务端（Bun）+ 本地持久化 | Node.js；本地 + 云端会话 |
| 多模态 | 适配器原生视觉输入 + 可选两段式视觉解析；本地解析 DOCX、PDF、CSV、XLSX | 通过所选模型输入图片 | 通过所选模型输入图片/PDF | 针对 Claude 优化的图片/PDF 输入 |
| **优点** | 五层端口架构清晰；版本化协议可被任意 UI/语言驱动；可直接嵌入 `ChatSurface`；官方模型适配器与 Provider Catalog；可插拔数据库持久化与崩溃恢复；Core 级权限强制；一等 Plugin 扩展包与生命周期 Hook（内置需求编排：WorkerDone 落盘屏障、幂等结算） | 极致精简（4 个工具 + 极短提示词），Token 开销低；可用 TS 扩展原地自改造并通过 npm/git 包分享；树状会话分支；TUI/RPC/SDK 模式灵活 | 同类最大开源生态；75+ Provider 与本地模型；TUI、Web、Desktop、IDE/ACP 成熟；客户端/服务端架构；内置 Agent、子代理、MCP、Skill | 与 Claude 模型深度协同优化；Hook、Skill、Worktree、回滚、Agent Teams 打磨成熟；官方 TS/Python Agent SDK；IDE/CI 集成强 |
| **缺点** | 1.0 版本生态尚小；Runtime/Server/CLI 依赖 Bun（暂无 Node.js 服务端目标）；Provider 目录规模小于 OpenCode（9 家官方适配、50 个模型 vs 75+）；终端 UI 以实用为主 | 默认不内置子代理和 Plan 模式；默认无权限审批/沙箱（需装扩展）；本地 JSONL 存储而非多客户端服务后端；无嵌入式 Web 聊天 UI | 完整产品 Monorepo 而非轻量嵌入式聊天库；大版本升级可能破坏服务端 API（如 2.0 迁移）；模块与存储替换不如 Nexum 端口化灵活 | 闭源且绑定 Anthropic 模型；不支持任意 OpenAI 兼容端点或本地模型；需付费订阅或 API 预算；Runtime 非开放中立协议 |
| **适合场景** | 自研 Web、桌面端或企业内部 Agent 产品，需要可嵌入聊天 UI、版本化协议、可替换数据库和会话断点恢复 | 想用 TypeScript 自由改造极简终端 Harness、并压低系统提示词开销的开发者 | 需要成熟、模型无关的开源编码 Agent，用于日常终端、IDE 或桌面端开发 | 全面采用 Anthropic Claude，希望开箱即用获得企业级成熟编码 Agent 的团队 |

## 为什么叫 Nexum

`Nexum` 取自“连接、绑定”的含义：它连接 Agent 的运行语义、环境能力、协议和不同交互 Surface。名字只叫 Nexum，因为核心价值不是某一个 UI 或某一类 Agent，而是让这些模块可以被清晰组合、替换和复用。

## 快速上手

执行 `npm install nexum-ai` 安装发布包，即可在进程中组合 Runtime 或在 Web 应用中嵌入 `ChatSurface`。安装配置、模型注册表、权限、提示词、子代理和组合案例，请阅读 **[快速入门指南](QUICKSTART.zh-CN.md)**。

### 创建时开启目标模式

创建 Session 时传入 `goalMode: true`，即可在创建后直接开启目标模式；省略该字段时默认为 `false`：

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode 是带监督的执行，而不是模型说“完成”就结束。对于持久化 Goal、显式 `successCriteria`、结构化编排验收条件或未完成子任务，Runtime 会在准入时创建并持久化同一个 `GoalRun`（冻结 `objective` 与 `criteria[]`，只接纳验证边界返回的结构化 `evidence[]`）。只有验证通过、证据非空且所有冻结条件满足时才允许 `session.completed`；未完成或可恢复工作自动续跑同一 GoalRun，连续无进展则进入 `needs_attention`，取消与不可恢复失败停止自动续跑。

普通问答没有持久化 Goal 时回答完即收敛，不会进入目标自动续跑。默认 Workbench 也已移除普通 Prompt 前的隐式意图分类模型调用，输入直接进入主模型；需求编排 Plugin 包仍保留，调用方可显式启用。Goal mode 下，可合理推断的选择直接采用默认值，结构化 Question 自动回答，“是否开始执行”类计划确认视为已授权并直接推进第一步；不可逆外部影响、明确安全边界或无法推断的关键业务规则仍可暂停等待用户，OS/Host/Sandbox 硬边界始终保留。

终态事件通过 `continuationAvailable`（`run.failed`、`session.failed`、`run.settled`）标明是否存在可安全重放的上下文；ChatSurface 将等待用户输入、等待权限、恢复中、可续跑失败、不可续跑失败和目标监督各状态分开呈现，并在运行进入不可继续的终态时冻结任务计时。

## Nexum 解决什么问题

一个 Agent 应用通常同时包含几类变化速度不同的内容：

- Coding Loop、Session、上下文压缩、权限和 Skill 调用等运行语义；
- 模型、文件系统、Shell、数据库、事件总线和 MCP 等环境能力；
- HTTP、SSE、进程内调用等传输边界；
- Web、Desktop、TUI、CLI 或业务系统等交互呈现。

如果这些内容全部放在同一层，替换一个 UI 会牵动 Agent Loop，替换存储会影响协议，测试也只能依赖完整应用启动。Nexum 的做法是把它们拆成可以独立理解、测试和替换的组合单元：Core 负责语义，Persistence/Integrations 负责环境，Application 负责编排，Protocol/Client/Server 负责外部边界，Surface 负责呈现。

### 结构化错误、任务进度看板与权限边界

- **统一错误契约** — Core 导出 `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` 以及 `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（例如 `NEXUM_MODEL_NETWORK_ERROR` 与兜底 `NEXUM_INTERNAL_ERROR`）。终态事件在兼容 `failureCode` 的同时携带 `error`，HTTP 错误响应也可在 `errorCode`、`message`、`traceId` 之外返回 `error`。`NexumClientError.error` 提供规范化后的安全诊断、可重试/可恢复标记与恢复动作，不泄露凭据、Prompt 或堆栈。
- **目标结果与续跑判断** — `session.recovery.pending` 使用 `recovery: "goal_supervisor"` 表示监督器接管续跑；`session.completed` 且 `data.goalVerified === true` 才代表验收通过的完成。`run.failed`、`session.failed` 与 `run.settled` 通过 `continuationAvailable` 标明终态后是否可安全续跑；默认 Workbench 普通 Prompt 不再做隐式意图分类模型调用。
- **可视化任务进度看板** — `orchestration.task.updated` 事件携带 `{ planID, task, progress }`。ChatSurface 为编排计划渲染可折叠进度条以及逐项状态、依赖、当前活动与失败摘要；没有编排计划时回退展示直接子代理进度。过期快照不会覆盖较新的任务状态，也不会让终态任务复活。
- **完全访问权限规则** — 显式全局 `{ action: "*", resource: "*", effect: "allow" }` 规则现在会直接放行危险工具，不再降级为询问，但显式 `deny` 规则仍优先。OS、Host 与 Sandbox 硬边界保持强制。

## 能做什么

Nexum 当前提供以下运行时能力：

- **Coding Loop**：模型流式输出、工具调用、工具结果、续跑和终态收敛；
- **Session**：创建、恢复、更新、取消、继续和并发运行边界；
- **Prompt admission**：输入先进入可恢复的会话队列，再由执行器推进；
- **Tool 与 Host**：文件读写、Shell 等宿主能力，以及工作目录和超时边界；
- **Permission**：`allow_once`、`allow_always`、`deny` 和 Session 隔离；
- **Question**：结构化反问、答案提交、取消和安全暂停；
- **Context 与 History**：项目上下文、消息历史、上下文预算、压缩和恢复；
- **Skill**：Skill 发现、注册、校验、调用和更新事件；
- **Model**：OpenAI-compatible Model、模型配置、能力探测和 Provider Catalog；
- **MCP**：MCP Server 注册、工具/资源/Prompt 发现、调用和 OAuth 控制；
- **Browser Runtime**：可选开启的 `normalized`/`passthrough` 双模式、四种宿主选择的适配器、有界诊断/请求与凭据引用登录、自适应 `browser_inspect_batch` 批量巡检；
- **Memory**：可替换的 Memory Port 和默认 Persistence 实现；
- **Event 与 Protocol**：JSON Envelope、能力发现、事件序列、SSE 和稳定错误；
- **持久化与恢复**：Session、消息、交互、事件、权限和执行状态可保存并在重启后恢复。

这些能力可以用于编码 Agent、企业内部助手、自动化工作台、长任务执行器、终端 Agent 或嵌入式聊天组件。UI 不需要复制这些状态机，只需要消费 Protocol/Client 暴露的状态和事件。

## 模块怎么划分

### 运行时边界

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface：Web · Chat · CLI · Desktop · TUI · 企业应用          │
│ 负责布局、交互和状态投影                                      │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport：Protocol · Client · Server              │
│ 负责版本化契约、Envelope、错误、事件和 HTTP/SSE              │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime 注入
┌──────────────────────────────▼───────────────────────────────┐
│ Application：Runtime Composer、Skill、Tool、Question 编排     │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core：运行语义和 Port          │  │ Environment：Persistence     │
│ Loop · Session · Permission    │  │ · Integrations               │
│ Context · Skill · Memory       │  │ 文件/内存/SQLite/Model/Host  │
└───────────────────────────────┘  └─────────────────────────────┘
```

依赖方向的核心原则是：Core 不导入实现包；Persistence 和 Integrations 实现 Port；Application 负责组合；Client 不依赖 Core 或 Server；Surface 不复制 Agent Loop。完整的[包职责与依赖方向](QUICKSTART.zh-CN.md#包职责)见快速入门指南，边界细节见[模块边界架构](docs/architecture/module-boundaries.zh-CN.md)。

## 文档直达

按需直接跳转到对应指南或参考文档；如果是第一次接触 Nexum，建议从 [Nexum 文档中心](docs/README.zh-CN.md) 按学习路径阅读。

| 分类 | 直达链接 |
| --- | --- |
| **快速入门** | [快速入门指南](QUICKSTART.zh-CN.md) · [组合案例目录](docs/examples/README.zh-CN.md) · [全栈聊天应用案例](docs/examples/full-stack-chat.zh-CN.md) |
| **模型与工具** | [模型与运行时](docs/capabilities/model-runtime.zh-CN.md) · [提示词体系与关系矩阵](docs/prompts/README.zh-CN.md) · [模型适配器与 Token 上限](docs/capabilities/model-adapters.zh-CN.md) · [本地 JS 函数调用](docs/capabilities/local-functions.zh-CN.md) · [外部集成](docs/capabilities/integrations.zh-CN.md) · [Browser Runtime](docs/capabilities/browser.zh-CN.md) |
| **Agent 核心能力** | [Session 会话](docs/capabilities/session.zh-CN.md) · [事件、SSE 与任务进度](docs/capabilities/events.zh-CN.md) · [上下文与历史](docs/capabilities/context-and-history.zh-CN.md) · [Skill 能力](docs/capabilities/skills.zh-CN.md) · [MCP 生命周期](docs/capabilities/mcp.zh-CN.md) |
| **扩展与联网** | [Plugin 接入指南](docs/capabilities/plugin-integration.zh-CN.md) · [Plugin 能力参考（英文）](docs/capabilities/plugins.md) · [可选联网搜索](QUICKSTART.zh-CN.md#可选联网能力) |
| **UI 与交互协议** | [UI 交互协议](docs/ui/interaction-protocol.zh-CN.md) · [Permission 协议](docs/ui/permission.zh-CN.md) · [Question 协议](docs/ui/question.zh-CN.md) · [UI 状态与可靠性](docs/ui/states.zh-CN.md) · [样式与主题适配](docs/ui/theming.zh-CN.md) |
| **模块与 API 参考** | [模块文档索引](docs/modules/README.zh-CN.md) · [Core](docs/modules/nexum-core.zh-CN.md) · [Application](docs/modules/nexum-application.zh-CN.md) · [Chat Surface](docs/modules/nexum-chat-surface.zh-CN.md) · [Runtime API 说明](apis/README.zh-CN.md)（[完整契约](apis/nexum.md)） |
| **架构设计** | [模块边界](docs/architecture/module-boundaries.zh-CN.md) · [运行时流程](docs/architecture/runtime-flow.zh-CN.md) |

公开使用文档均提供中文镜像，点击页面顶部语言链接即可切换。

### 事件订阅、断线恢复与任务进度面板

事件相关内容已汇总到一篇文档：[事件、SSE 与任务进度](docs/capabilities/events.zh-CN.md)，避免在 README、Session 和 Plugin 文档之间来回拼凑：

- **怎么订阅与断线恢复**：[快速订阅与游标](docs/capabilities/events.zh-CN.md#2-快速订阅)（Client `session.events()` 与 `curl -N`）、`state.lastSequence` / `Last-Event-ID` / `onGap` / `410` 恢复规则。
- **有哪些进度事件、字段是什么**：[完整事件目录](docs/capabilities/events.zh-CN.md)（第 4 节）与[任务进度关键字段](docs/capabilities/events.zh-CN.md)（第 5 节），覆盖 `session.started`、`run.started`、`tool.started` / `tool.completed`、`session.recovery.pending` 等。
- **Goal、Orchestration、task 快照如何组合**：注意 `orchestration.plan.accepted` / `worker_done` / `plan.completed` 属于 **Execution Journal**（HTTP 拉取）而非 SSE 事件（第 6 节）；聚合进度读 `state.orchestrations.verifiedTasks / totalTasks`，子任务明细读 `subagent.list`（第 7 节）。
- **可直接运行的进度面板示例**：见[任务进度面板完整示例](docs/capabilities/events.zh-CN.md#9-任务进度面板完整示例)，演示 SSE 实时事件、`state` 快照、`subagent.list` 与 Journal 的组合及跨 Run 恢复。

## 长任务稳定性验证（12 小时目标）

2026-12-16，我们在开启目标模式、上传需求文档的同一个持久 Session 中，
对 WorkOS 企业交付场景进行了 12 小时目标长任务稳定性验证。**12 小时全程 588,425 次请求，服务端 5xx 为零；峰值 RPS 377；数据库暂停、连接 kill、进程硬杀三类故障全部秒级自愈，健康状态始终正常。**

> **一句话总结**：单一持久 Session 连续扛住 40–50 并发客户端 12 小时混合长任务负载，完成 27 个自动批次（每批 5 项目 × 20 任务）且校验全对，期间注入三次故障均未影响服务连续性。

| 维度 | 指标 | 实测值 | 说明 |
| --- | --- | ---: | --- |
| 服务错误 | 5xx 响应 | **0** | 12 小时 588,425 次请求，服务端零错误 |
| 请求量 | 累计观察请求 | **588,425 次** | 采样器累计值 |
| 吞吐能力 | RPS | **峰值 377** | 40–50 并发长任务混合负载下测得 |
| 并发能力 | 并发客户端 | **40–50** | 长任务混合负载 |
| 故障恢复 | PostgreSQL 暂停 | **8.1–12.1 秒** | 服务健康状态恢复 |
| 故障恢复 | 连接 kill | **约 3 秒** | 连接池等待数恢复为 0 |
| 故障恢复 | 进程硬杀 / 优雅重启 | **4.2–4.3 秒** | 健康状态保持正常 |
| Session 连续性 | 持久 Session | **1 个** | Runtime 重连和上下文压缩后恢复原始目标、事实和指标 |
| 长周期执行 | 已完成周期 | **11 个** | 每周期 8 个任务，状态流转 8/8 |
| 批次执行 | 自动批次 | **r1–r27 完成，r28 已启动** | 每批次 5 个项目 × 20 个任务；状态校验 100/100，评论 100、标签 40、里程碑 10、审批 100，不变量 0 |
| 运行状态 | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | 运行观测快照 |
| 计数错误 | 总数 / 类型 | **5,230 / 全部 4xx** | 服务端 5xx 为 0 |
| 基础设施 | PostgreSQL | 16，Docker，端口 35432 | `shared_buffers=128MB` |
| 运行栈 | API / worker / 主机 | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / 10 核 macOS | Tomcat 200 线程；HikariCP 20 个连接 |
| 资源占用 | 数据库 / 导出 / 可用磁盘 | 1.1 GB / 17 GB / 135 GB | 运行观测快照 |
| 验证结果 | 自动化测试 | 44/44 通过 | 包含完成任务 restore 修复 |
| 后续项 | 通知计数 | 期望 +2，实际 +1 | 事件语义仍需确认 |

## 项目状态

当前仓库已经具备可独立组合的 Core、Persistence、Integrations、Application、Protocol、Server、Client 和 Surface；Test Workbench、文件持久化、SQLite 持久化、HTTP/SSE、CLI、权限、Question、Skill、MCP 和执行恢复均有对应实现或验证入口。Nexum 仍处于持续演进阶段，新增能力优先通过 Port、Protocol 和可替换模块接入，避免把宿主 UI 或具体供应商绑定进 Core。

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.xlsx、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、XLSX、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。XLSX 会按工作表在本地解析并建立索引，供有界搜索和读取；ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。

## Function Calling 模块

安装单一公共包后，可从 `nexum-ai/function-calling` 及 `/csv`、`/attachment`、`/workspace`、`/git`、`/browser`、`/web`、`/shell`、`/orchestration` 等 Group subpath 导入协议优先的工具。工具包会随构建默认导出，但不会自动注入 Agent；宿主必须为目标 Session 显式注册 Tool 或 Tool Group。CSV 只提供有界、结构化的 `inspect`、`sample`、`query`、`aggregate`，不接受任意 SQL；写入和执行 Group 必须显式授权 capability。
## License

MIT
