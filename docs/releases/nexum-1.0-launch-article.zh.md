# Nexum 1.0「Hermes」：把 Agent Runtime 做成可拆的端口，而不是又一个成品

> 原文发布于 GitHub：https://github.com/lvdaxianer/nexum-ai
> 安装：`npm install nexum-ai`（运行时需要 Bun >= 1.4.4，MIT 协议）

先说清楚谁不适合：想要一个装完就用的 AI 编程工具，直接选 Claude Code、OpenCode 或 Codex，Nexum 不会比它们更省事。Nexum 是给另一类场景准备的：你想把 Agent 能力嵌进自己的产品——内部助手、运维工作台、业务系统里的聊天入口——同时前端、数据库、模型端点都自己说了算。

如果你正被这类问题折磨——"换个模型要改代码重新部署"、"任务跑到一半挂了 token 全白花"、"成品工具的 UI 拆不出来样式改不动"——可以往下看看我们做的这套东西。

![Nexum 工作台：流式回答与工具调用](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/v1.0.0/docs/assets/readme/zh-streaming.png)

## Nexum 是什么

一句话：**UI 无关、协议优先、可组合的 Agent Runtime**。一个 npm 包，同时给你五层东西，每层都是可替换的端口：

- **Core**：Agent 运行语义（循环、Session、权限、上下文、Skill）
- **Persistence / Integrations**：环境能力（Memory、File、SQLite、PostgreSQL 存储；模型、MCP、文件、Shell）
- **Application**：把上面几层组装成一个 Runtime
- **Protocol / Client / Server**：版本化协议 `nexum.runtime.v1` + HTTP/SSE 服务
- **Surface**：ChatSurface Web 组件、CLI、TUI——同一个 Runtime 长出来的不同皮

嵌入方只依赖 Protocol。你的前端用 React 还是 Vue、后端用 Node 还是 Go，协议说了算，Agent 核心逻辑一行不用动。

## 差异化在哪：六个有名字的概念

市场上 Agent 框架很多，卖点大多是"工具多、模型多"。我们把差异化做成了六个可以指认的运行时语义，每个都有名字、有机制、不是形容词。

### 1. 基于 Skill 的 Function Calling 懒加载

Skill 在 frontmatter 里声明自己需要哪些工具。一个 Session 解析出自己的工具目录之前，宿主 Provider 一直保持懒加载；模型永远看不到用不到的工具。

别的框架比的是"接了 75 家模型"，我们比的是"模型的 Function Calling 目录什么时候才生成"。工具进不了模型的上下文，就不占 token、不产生误调用。

### 2. 一等 Plugin 扩展包

Plugin 是与 Skill 平级的顶层扩展包：一个 `@plugin` 激活，解锁一组 Skill、Function、Workflow 和生命周期 Hook，入口模块激活之后才动态加载。也可以不写 `@`，用自然语言命中（Manifest 里的 intents/keywords 做轻量路由，多个候选时不激活、请求澄清）。

内置的**需求编排 Plugin** 是这套机制的样板间：一句话需求，它拆解成多个并行子代理 Session 执行、跟踪各自状态、收敛最终结果。插件模型的原始推理过程通过 `plugin.model.*` 协议实时流到 UI，不摘要、不改写。

![子代理并行委派演示](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/v1.0.0/docs/assets/readme/subagent-demo.gif)

### 3. Durable Inbox：崩溃是一等公民

Prompt 准入先于执行落盘。崩溃、断连、重新部署之后，Session 从有序事件日志的 `lastSequence` 接着跑，不从头再来。长任务跑到一半挂了，白花的是那几秒，不是前面几小时的 token。

### 4. 协议级权限强制

危险工具调用在协议层暂停，等一个结构化的人工决策再恢复。安全检查住在 Core 里，不靠 prompt 劝模型向善，也不靠"希望它别乱来"。

![权限审批](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/v1.0.0/docs/assets/readme/zh-permission.png)

### 5. Session 级状态

工具目录、Skill、Plugin、提示词全部按 Session 解析。切换 Session 就是切换整套能力集——同一个 Runtime，销售助手和运维助手看到的工具完全不同。

### 6. Goal Mode

按 Session 开关：自动批准"仅询问类"权限，显式拒绝和 Host/沙箱安全检查保持强制。适合放出去跑长任务，又不放弃安全底线。

## 能力地图：每个模块能干什么

| 模块 | 能做什么 |
| --- | --- |
| **模型层** | 9 个官方适配器（OpenAI Responses、Anthropic Messages、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、Mistral、Gemini），50 个内置模型预设，Provider Catalog 支持 HTTP 热更新注册表，自部署/代理端点走 OpenAI 兼容协议接入 |
| **子代理** | 内置 `subagent` / `subagent_fork` / `subagent_collect` 三件套：主 Agent 委派独立工作给并行 child Session，ChatSurface 原生渲染子任务实时状态、只读 transcript 和结算报告；配合需求编排 Plugin 自动拆任务 |
| **Skill / MCP / 工具** | Session 级懒加载工具目录；MCP（含 OAuth 生命周期）、HTTP 工具、本地 JavaScript 函数共用同一个 `NexumToolBinding` 契约和同一套权限/超时/取消边界 |
| **多模态** | 两段式视觉解析：视觉模型先读图，任务模型再看提示词；DOCX、PDF、CSV、XLSX 本地解析，文件内容直接进上下文 |
| **持久化** | Memory / File / SQLite / PostgreSQL 四个存储端口，换存储不动语义层 |
| **交互面** | ChatSurface（容器自适应、亮暗主题、CSS 变量覆盖、Web Component 形式 `<nexum-chat>`）+ CLI + TUI + HTTP/SSE，同一个包出 |

![Skill 注册表](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/v1.0.0/docs/assets/readme/zh-skills.png)

## 12 小时压测：数据比形容词诚实

发布前跑了一轮 12 小时长任务稳定性验证：一个持久 Session、Goal Mode 开启、挂需求文档，40–50 个并发客户端混合长任务负载。

| 维度 | 结果 |
| --- | --- |
| 服务错误 | **588,425 次请求，服务端 5xx = 0** |
| 吞吐峰值 | **377 RPS** |
| 故障注入：PostgreSQL 暂停 | 8.1–12.1 秒恢复 |
| 故障注入：连接池 kill | 约 3 秒恢复 |
| 故障注入：进程硬 kill | 4.2–4.3 秒恢复，健康检查全程正常 |
| 长周期执行 | 27 个自动化轮次完成（5 项目 × 20 任务），状态校验 100/100 |

三类故障注入全部秒级自恢复，Session 目标、事实和指标靠事件日志重放完整找回。中间还有一次上下文压缩触发的恢复，同样无损。

## 和 Pi、OpenCode、Claude Code 怎么选

| 你的处境 | 建议 |
| --- | --- |
| 个人开发者，要装完就用的终端编码工具 | Claude Code / OpenCode，别犹豫 |
| 想要极简 harness，愿意自己写 TS 扩展 | Pi |
| 给自己的产品嵌 Agent 能力，UI/存储/模型想自己掌控 | **Nexum** |
| 已经在用 OpenCode，被大版本升级 break 过服务端 API | 值得看一眼 Nexum 的端口化做法 |

我们的短板也摆在这：生态刚起步、Runtime/Server 端依赖 Bun（暂无 Node 服务端目标）、终端 TUI 能用但谈不上最好看。这些都在路上，issue 区直接聊。

## 五分钟上手

```bash
npm install nexum-ai
```

```ts
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="zh-CN" />
}
```

嵌进页面就是一个可组合的聊天组件；同一套 Runtime 还能直接起 CLI、TUI 或 HTTP/SSE 服务。完整文档和组合示例在仓库 docs 目录，全中文镜像。

## 链接

- GitHub：https://github.com/lvdaxianer/nexum-ai（v1.0.0 已打 tag）
- npm：https://www.npmjs.com/package/nexum-ai
- 发布说明：`docs/releases/1.0.0.md`

觉得有用可以点个 Star。遇到场景不匹配的地方，开 issue 比默默关掉对我们帮助大——端口化架构意味着很多"不支持"换个实现就能补上。
