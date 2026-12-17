# Nexum 1.0 发布：一个可嵌入、协议优先的 Agent Runtime（TS/Bun，MIT）

先说清楚谁不适合：想要一个装完就用的 AI 编程工具，直接选 Claude Code、OpenCode 或 Codex，Nexum 不会比它们更省事。Nexum 是给另一类场景准备的：你想把 Agent 能力嵌进自己的产品——内部助手、运维工作台、业务系统里的聊天入口——同时前端、数据库、模型端点都自己说了算。

## 它是什么

五层架构，每层是可替换的端口：

- **Core**：Agent 运行语义（循环、Session、权限、上下文、Skill）
- **Persistence / Integrations**：Memory/File/SQLite/PostgreSQL 存储、模型、MCP、Shell
- **Application**：组装 Runtime
- **Protocol / Client / Server**：版本化协议 `nexum.runtime.v1` + HTTP/SSE
- **Surface**：ChatSurface Web 组件、CLI、TUI——同一 Runtime 的不同皮

嵌入方只依赖 Protocol。React 还是 Vue、Node 还是 Go，Agent 核心逻辑一行不动。

## 六个具名概念

- **基于 Skill 的 Function Calling 懒加载**：Skill 在 frontmatter 声明所需工具；Session 解析自己的工具目录，Provider 在此之前保持懒加载。模型永远看不到用不到的工具，不占 token、不误调用
- **一等 Plugin 扩展包**：一次 `@plugin` 激活解锁 Skill、Function、Workflow、生命周期 Hook；内置需求编排 Plugin 把需求拆解为并行子代理 Session；插件模型推理流实时呈现到 UI
- **Durable Inbox**：Prompt 准入先于执行落盘；崩溃、断连、部署后从 `lastSequence` 恢复
- **协议级权限强制**：危险工具调用暂停运行等待结构化决策，检查在 Core 层不在提示词里
- **Session 级状态**：工具、Skill、Plugin、提示词全部按 Session 解析，切 Session 即切整套能力集
- **Goal Mode**：自动批准仅询问类权限，显式拒绝与 Host/沙箱检查保持强制

## 能力地图

- **模型**：9 个官方适配器（OpenAI Responses、Anthropic Messages、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、Mistral、Gemini）、50 个内置预设、Provider Catalog HTTP 热更新注册表、OpenAI 兼容端点
- **子代理**：`subagent` / `subagent_fork` / `subagent_collect` 三件套 + 实时 UI
- **工具**：Session 级懒加载目录；MCP（含 OAuth）、HTTP 工具、本地 JS 函数共用同一契约与权限边界
- **多模态**：两段式视觉解析；DOCX/PDF/CSV/XLSX 本地解析
- **持久化**：Memory / File / SQLite / PostgreSQL 四个端口
- **交互面**：ChatSurface（容器自适应、亮暗主题、`<nexum-chat>` Web Component）+ CLI + TUI + HTTP/SSE

## 12 小时压测

一个持久 Session、40-50 并发客户端混合长任务负载：

- 588,425 次请求，服务端 5xx = 0
- 峰值 377 RPS
- 注入 PostgreSQL 暂停 / 连接池 kill / 进程硬 kill，全部秒级自恢复
- 27 个自动化轮次完成，状态校验 100/100

## 短板也摆在这

生态刚起步；服务端依赖 Bun（暂无 Node 目标）；Provider 目录比 OpenCode 小（9 适配器 50 预设 vs 75+）；TUI 能用但不好看。

## 快速上手

```bash
npm install nexum-ai
```

```ts
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

- GitHub：https://github.com/lvdaxianer/nexum-ai
- npm：https://www.npmjs.com/package/nexum-ai

欢迎吐槽，尤其是"凭啥要 Bun"、"端口化是不是过度设计"这类问题——几个设计决定本来就值得争。
