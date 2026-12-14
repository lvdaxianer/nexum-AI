# Nexum：把 Agent 引擎从聊天产品里拆出来，开源了

先说结论：**如果你想要的是一个装完就能用的 AI 编程工具，这个项目不适合你，直接去用 Claude Code / Codex 就好。**
但如果你在给自己的产品加 Agent 能力——内部助手、自动化工作台、嵌入式的聊天组件——不想被某个 UI 绑死，那可以往下看两分钟。

Nexum 是一个 UI 无关、协议优先的 Agent Runtime，MIT 协议，npm 一个包装完：

```bash
npm install nexum-ai
```

你同时得到三样东西：

- 一个可以**嵌进你自己页面**的聊天组件 `ChatSurface`（Web Component，亮/暗主题，不吃布局）
- 一个**能直接用的 CLI / TUI**
- 一个 **HTTP/SSE 服务端**，版本化协议，任何语言写的客户端都能对接

GitHub：https://github.com/lvdaxianer/nexum-ai
npm：https://www.npmjs.com/package/nexum-ai

---

## 先看看长什么样

平时干活的样子——流式输出，工具调用一步一步看得见：

![流式回答 + 工具调用](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/develop/docs/assets/readme/en-streaming.png)

模型想执行危险操作（比如跑 shell 命令）时，会停下来等你批准，这个拦截是在**协议层**做的，不靠 prompt 劝模型向善：

![权限确认](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/develop/docs/assets/readme/en-permission.png)

模型列表可以**运行时热更新**，换个模型不用重启服务：

![运行时模型配置](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/develop/docs/assets/readme/en-model.png)

Skill 注册进来会先做校验，模型在下一次请求时就能看到：

![Skill 注册表](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/develop/docs/assets/readme/en-skills.png)

### 一段录屏：并行子 Agent

下面这个 GIF 值得看完：主 Agent 自己推理，然后把代码评审和冒烟测试分别丢给两个独立的子 Session 并行跑，实时盯着它们的状态，最后回收结果。画面全部由可嵌入的 ChatSurface 渲染，这段 UI 你也能原样拿走，嵌进自己的产品：

![并行子 Agent 实录](https://raw.githubusercontent.com/lvdaxianer/nexum-ai/develop/docs/assets/readme/subagent-demo.gif)
---

## 核心能力，挨个说

### 1. 五层架构，每层都能单独换掉

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · 你的业务系统      │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: 版本化协议 · 事件 · 错误码 · HTTP/SSE   │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime 组装 · Skill · Tool · Question 编排      │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: Agent 运行时语义        │  │ Environment: Persistence   │
│ 循环 · Session · 权限 · 上下文 │  │ · Integrations             │
└──────────────────────────────┘  └─────────────────────────────┘
```

语义、存储、模型、协议、UI 五件事各归各的层。换 SQLite 到 PostgreSQL、换 OpenAI 到自部署的端点、换掉整个前端，Core 一行不用动。Client 只依赖 Protocol，永远不依赖 Core/Server——意味着你拿 Go 写客户端也行。

### 2. 会话能扛住重启

输入先进一个**持久化收件箱**，再排队执行；过程中产生的事件按序落日志，带 SSE 游标。进程崩了、断网了、重新部署了，客户端拿着 `lastSequence` 接着读就行。UI 永远不用从"一堆文本"里重新猜状态。

### 3. 权限是 Core 强制的，不是劝出来的

危险工具调用会触发结构化的 Permission 请求，执行暂停，等人工（或你宿主应用的审批逻辑）决定继续还是拒绝。还有 Question 机制，模型反问用户、拿到答案再继续跑。Permission 和 Question 都是版本化协议里的标准消息，你的客户端按协议处理就行，不用自己发明交互格式。

### 4. 工具按需加载，不是一股脑塞给模型

Session 级别的工具目录：Skill 在 frontmatter 里声明自己要哪些工具，宿主侧的工具 Provider 保持懒加载，模型只看得见当前 Session 相关的工具。MCP、HTTP、本地 JavaScript 函数共享同一个 `NexumToolBinding` 契约，权限、超时、取消的边界是统一的。

### 5. 并行子 Agent 是一等公民

`subagent` / `subagent_fork` / `subagent_collect` 内置支持：主 Agent 委派任务、分叉子会话、收集结果。ChatSurface 会实时渲染子 Session 的状态、只读 transcript 和回收的结果，上面那张 GIF 就是这套原生能力跑出来的。

### 6. 模型自由

运行时的模型注册表，HTTP 热更新；两阶段多模态流水线——图片先过视觉模型解析成文本，再进任务模型；DOCX / PDF / CSV / XLSX 本地解析。全局角色 prompt 和 Session 级 prompt 分开维护，可以叠加。

### 7. 一个包，所有端

`npm install nexum-ai` 之后按 ESM 子路径 import 你需要的部分。CLI、TUI、HTTP/SSE 服务端从同一个 Runtime 出，不会出现"CLI 一个行为、网页端另一个行为"的撕裂。

---

## 横向对比：Nexum / Claude Code / Codex CLI / OpenCode / Pi / DeepSeek CLI

先说清楚：**这几个不完全是同类**。Claude Code、Codex CLI、DeepSeek CLI 是"装完就用的成品编程工具"；OpenCode 是开源的成品 + 服务端；Pi 是极简主义的可编程 harness；Nexum 是**给产品打底的可嵌入 Runtime**。放在一起比，是想让你一眼看清它站在哪：

| 维度 | **Nexum** | Claude Code | Codex CLI | OpenCode | Pi | DeepSeek CLI |
| --- | --- | --- | --- | --- | --- | --- |
| 一句话定位 | 可嵌入的 Agent Runtime + UI 组件 | 商业成品，打磨最好 | OpenAI 官方的终端 Agent | 开源的成品编程 Agent + 服务端 | 极简可编程 harness | DeepSeek 官方终端工具 |
| 开源 | MIT | ❌ | MIT | MIT | MIT | 部分开源 |
| 自带 UI | `ChatSurface` Web 组件，可嵌入任意页面 | 终端 + IDE 插件 | 终端 | TUI/Web/Desktop/IDE | TUI | 终端 |
| 协议 | 版本化 `nexum.runtime.v1`，SSE 事件流 | 官方 SDK | 官方 SDK | 服务端 API + 客户端 SDK | RPC / 进程内 SDK | — |
| 换 UI / 写自己的前端 | ✅ 这就是设计目的 | ❌ | ❌ | 可以，但要跟着它的服务端走 | 可以 | ❌ |
| 模型选择 | OpenAI 兼容端点 + 热更新注册表 | 只用 Claude | 以 OpenAI 为主 | 75+ 提供商，含本地模型 | 15+ 提供商 | 主要 DeepSeek 系列 |
| 存储 | Memory / File / SQLite / PostgreSQL 端口可换 | 本地 + 云端 | 本地 | 本地 + 服务端 | 本地 JSONL | 本地 |
| 崩溃恢复 | 持久化收件箱 + 事件日志，`lastSequence` 续传 | `/rewind` 会话回溯 | 会话持久化 | 本地快照 | 会话树（`/tree`） | 基础持久化 |
| 权限机制 | Core 强制 + 结构化审批协议 | 规则 + Hooks，企业级 | 审批模式 | 权限规则 + 模式 | 默认无 | 基础审批 |
| 子 Agent | 内置并行 `subagent`/`fork`/`collect`，UI 实时渲染 | 子 Agent + Agent teams | 云端并行任务 | 主/后台子 Agent | 无内置，靠扩展 | 无 |
| 工具/MCP/Skill | Session 级懒加载目录，MCP + OAuth | 全家桶，最成熟 | 工具 + MCP | 工具 + MCP + 插件 | 4 个核心工具 + TS 扩展 | 基础工具 |
| 适合谁 | **要把 Agent 嵌进自己产品**的团队 | 重度 Claude 用户，要最省心 | OpenAI 生态用户 | 要开源成品 + 自托管 | 喜欢自己动手的极简派 | DeepSeek 深度用户 |

一句话总结这张表：

- **要开箱即用、不差钱** → Claude Code 体验确实最好，这点不抬杠。
- **要在 OpenAI 生态里用开源终端工具** → Codex CLI。
- **要开源、功能全、模型选择多** → OpenCode，生态最大。
- **喜欢极简、愿意自己写扩展** → Pi，四个工具打天下。
- **要往自己的产品里嵌一个 Agent 引擎**，前端、数据库、模型都想自己说了算 → Nexum 就是干这个的。

---

## 现在的状态

早期 beta（`0.4.0-beta.x`）。Core / Persistence / Integrations / Application / Protocol / Server / Client / Surface 各层都能跑，文件和 SQLite 持久化、HTTP/SSE、CLI、权限、Questions、Skills、MCP、执行恢复都有实现，测试和验证入口在各自包里。

已知短板也说在前面：生态还小；Runtime/Server/CLI 目前要求 Bun ≥ 1.4.4，Node.js 服务端还没做；内置提供商没 OpenCode 多；TUI 能用但谈不上最好看。这些都在路上，欢迎来 issue 里催。

## 链接

- GitHub：https://github.com/lvdaxianer/nexum-ai —— 觉得有意思麻烦点个 Star
- npm：https://www.npmjs.com/package/nexum-ai
- 快速上手：[QUICKSTART.md](https://github.com/lvdaxianer/nexum-ai/blob/develop/QUICKSTART.md)
- 文档入口：[docs/README.md](https://github.com/lvdaxianer/nexum-ai/blob/develop/docs/README.md)（每页都有中文镜像）
- License：MIT

有问题直接开 issue，或者在评论区聊聊你的场景——比如你正在做什么产品、卡在哪，比 Star 对我更有用。
