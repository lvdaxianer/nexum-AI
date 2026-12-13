# Nexum

[English](README.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [文档中心](docs/zh-CN/README.md) · [快速上手](docs/zh-CN/examples/full-stack-chat.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**UI 无关 · 协议优先 · 可组合**

Nexum 是一个 UI 无关、协议优先、可组合的 Agent Runtime。它把 Agent 的运行语义、环境实现、应用编排、网络协议和交互 Surface 拆成清晰的模块，让同一套 Agent 能力可以被 Web、Desktop、TUI、CLI 或企业内部应用复用。

Nexum 不是绑定某个 UI 的完整聊天产品，也不是把所有能力塞进一个“大 Agent 类”。它提供可运行的默认组合，同时允许替换模型、存储、Host、MCP、协议客户端和 UI。

### 抽象是核心

每个关注点——语义、存储、模型、协议、UI——都位于可替换的端口之后。你在边界上选择实现来组合 Runtime，而不是 fork 一个框架再改。

![Nexum 工作台:流式输出与工具调用](docs/assets/readme/zh-streaming.png)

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
  实时展示子代理状态、只读完整转录和回收结果。见[使用 Subagent 子代理](#使用-subagent-子代理)。
- **会话在重启后存活** — durable 收件箱 + 有序事件日志与 SSE 游标,
  崩溃、断线、部署后从 `lastSequence` 无缝续跑。
- **Core 级权限强制** — 危险工具调用进入结构化审批协议,暂停/恢复
  执行,而不是靠提示词“自觉”。
- **工具与 Skill 按需加载** — Session 级工具目录;MCP、HTTP、本地
  JavaScript 函数共用同一个 `NexumToolBinding` 契约。
- **模型自由** — HTTP 热更新运行时模型注册表;图片与文档走两段式
  多模态解析。
- **一个包,所有形态** — `npm install nexum-ai` 后,既可以把
  `ChatSurface` 嵌进你的应用,也可以用同一套 Runtime 发布 CLI、TUI
  和 HTTP/SSE 服务。

## 为什么选择 Nexum

大多数 Agent 框架只给你一个聊天循环,恢复、权限、工具和 UI 集成都要自己补。Nexum 把这些能力做成了可组合的运行时语义:

| 关注点 | 常见 Agent 框架 | Nexum |
| --- | --- | --- |
| 任务中途崩溃或重启 | 内存态循环直接丢失 | durable 收件箱 + 有序事件日志,从 `lastSequence` 恢复 |
| 危险工具调用 | 依赖提示词"自觉" | Core 强制的权限策略,可暂停/恢复的审批协议 |
| 工具暴露 | 每次请求带上全部工具 | Session 级工具目录,Provider 懒加载 |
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

- Skill 在 frontmatter 中声明所需工具;宿主注册的 Provider 保持懒加载,直到某个 Session 解析自己的工具目录
- 模型只看到与当前 Session 相关的工具,Skill 声明变更在下一个模型请求即生效
- MCP、HTTP 和本地 JavaScript 函数共用同一个 `NexumToolBinding` 契约,以及同一套权限、超时和取消边界

![Skill 注册表:先注册校验,再进入模型上下文](docs/assets/readme/zh-skills.png)

### 模型自由

- 运行时模型注册表:通过 HTTP 热更新模型、探测能力,稳定错误码配合可配置的重试与退避
- 两段式多模态管线:视觉模型先解析图片,再交给任务模型;DOCX、PDF、CSV、XLSX 在本地解析
- 全局角色提示词与 Session 级提示词分层管理、互不覆盖

![运行时模型配置:任务模型与多模态解析模型](docs/assets/readme/zh-model.png)

### 一个包,所有形态

- 只需 `npm install nexum-ai`,通过带类型的 ESM subpath 按需导入
- 可嵌入的 `ChatSurface` 组件:容器自适应、明暗主题、CSS 变量覆盖,不绑定固定页面布局，并提供按 Session 开启的目标模式复选框；目标模式自动通过需要询问的权限，但仍保留显式拒绝和 Host/Sandbox 安全限制
- CLI、TUI 和 HTTP/SSE Server 由同一套 Runtime 支撑

## 与 Pi、OpenCode、Claude Code 对比

Pi、OpenCode 和 Claude Code 都是开箱即用的终端优先编码 Agent；Nexum 则是一个**可嵌入、协议优先的 Agent Runtime**，面向需要自研 Agent 产品的团队，同时用同一套 Runtime 提供 CLI、TUI 和 ChatSurface。Nexum 的运行语义大量参考了 OpenCode，但将其封装为可替换端口而非单一产品。下表基于截至 2026 年底的公开资料，概括四者的取舍。

| 维度 | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 核心定位 | UI 无关的 Agent Runtime + 可嵌入 UI | 极简、可自扩展的 Agent Harness | 功能完整的开源编码 Agent | 打磨成熟的商业编码 Agent |
| 许可证与成本 | MIT；自带模型 Key | MIT；自带模型 Key | MIT；BYOK、本地模型或 Zen/Go | 闭源商业软件；Claude 订阅或 API 按量计费 |
| 模型支持 | OpenAI 兼容端点；HTTP 热更新注册表 | 15+ Provider；支持会话中切换 | 通过 Models.dev 支持 75+ Provider 及本地模型 | Anthropic Claude（API、Bedrock、Vertex） |
| 嵌入与交互形态 | HTTP/SSE 协议、`ChatSurface` Web Component、CLI/TUI | TUI、print/JSON、RPC、Node 进程内 SDK | TUI、Web/Desktop、IDE/ACP、`@opencode/client` | CLI、IDE 插件、headless `-p`、Claude Agent SDK（TS/Python） |
| 工具、MCP 与 Skill | Session 级懒加载工具目录；MCP + OAuth；Skill | 4 个默认工具（`read`/`write`/`edit`/`bash`）；TS 扩展 + Skill；内置/扩展 MCP | 完整工具集、MCP、Skill、插件 | 完整工具集、MCP、Skill、Hook、插件 |
| 子代理 | 内置 `subagent`、`subagent_fork`、`subagent_collect` 及实时 UI | 默认不内置，通过扩展/包安装 | 内置主 Agent + 后台子代理 | 内置子代理、fork 子代理、Agent Teams |
| 权限与恢复 | Core 强制审批；durable 收件箱 + 有序事件日志（`lastSequence`） | 默认无审批弹窗；树状 JSONL 会话（`/tree` 分支） | 权限规则、Build/Plan 模式、本地会话快照 | 细粒度权限、Hook、Worktree、`/rewind` |
| 运行时与存储 | Bun `>=1.4.4`；Memory、File、SQLite 或 PostgreSQL 端口 | Node.js；本地 JSONL 会话树 | 客户端/服务端（Bun）+ 本地持久化 | Node.js；本地 + 云端会话 |
| 多模态 | 两段式视觉解析；本地解析 DOCX、PDF、CSV、XLSX | 通过所选模型输入图片 | 通过所选模型输入图片/PDF | 针对 Claude 优化的图片/PDF 输入 |
| **优点** | 五层端口架构清晰；版本化协议可被任意 UI/语言驱动；可直接嵌入 `ChatSurface`；可插拔数据库持久化与崩溃恢复；Core 级权限强制；两段式多模态 | 极致精简（4 个工具 + 极短提示词），Token 开销低；可用 TS 扩展原地自改造并通过 npm/git 包分享；树状会话分支；TUI/RPC/SDK 模式灵活 | 同类最大开源生态；75+ Provider 与本地模型；TUI、Web、Desktop、IDE/ACP 成熟；客户端/服务端架构；内置 Agent、子代理、MCP、Skill | 与 Claude 模型深度协同优化；Hook、Skill、Worktree、回滚、Agent Teams 打磨成熟；官方 TS/Python Agent SDK；IDE/CI 集成强 |
| **缺点** | 处于 Beta 早期（`0.4.0-beta.x`），生态较小；Runtime/Server/CLI 依赖 Bun（暂无 Node.js 服务端目标）；内置 Provider 少于 OpenCode；终端 UI 以实用为主 | 默认不内置子代理和 Plan 模式；默认无权限审批/沙箱（需装扩展）；本地 JSONL 存储而非多客户端服务后端；无嵌入式 Web 聊天 UI | 完整产品 Monorepo 而非轻量嵌入式聊天库；大版本升级可能破坏服务端 API（如 2.0 迁移）；模块与存储替换不如 Nexum 端口化灵活 | 闭源且绑定 Anthropic 模型；不支持任意 OpenAI 兼容端点或本地模型；需付费订阅或 API 预算；Runtime 非开放中立协议 |
| **适合场景** | 自研 Web、桌面端或企业内部 Agent 产品，需要可嵌入聊天 UI、版本化协议、可替换数据库和会话断点恢复 | 想用 TypeScript 自由改造极简终端 Harness、并压低系统提示词开销的开发者 | 需要成熟、模型无关的开源编码 Agent，用于日常终端、IDE 或桌面端开发 | 全面采用 Anthropic Claude，希望开箱即用获得企业级成熟编码 Agent 的团队 |

## 为什么叫 Nexum

`Nexum` 取自“连接、绑定”的含义：它连接 Agent 的运行语义、环境能力、协议和不同交互 Surface。名字只叫 Nexum，因为核心价值不是某一个 UI 或某一类 Agent，而是让这些模块可以被清晰组合、替换和复用。

## 发布包安装

Nexum 对用户只发布一个 `nexum-ai` 包，不发布独立的 application、core 或 client 包。安装编译后的产物后，通过 subpath 使用模块：

```bash
npm install nexum-ai
```

```ts
import { createLocalRuntime } from "nexum-ai/application"
import { Nexum } from "nexum-ai/client"
import { createFilePersistence } from "nexum-ai/persistence/file"
```

完整入口和每个模块的使用说明见[模块文档索引](docs/zh-CN/modules/README.md)。

### 可选联网能力

联网搜索和网页读取通过独立的 `nexum-ai/web` subpath 提供。宿主从
`nexum-ai/integrations` 注册具体 Provider，再按 Runtime 或 Session 显式绑定：

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import { createNexumWebBindingRegistry } from "nexum-ai/web"
import { HttpWebFetchProvider, TavilySearchProvider } from "nexum-ai/integrations"

const web = createNexumWebBindingRegistry({
  searchProviders: [new TavilySearchProvider()],
  fetchProviders: [new HttpWebFetchProvider()],
  runtimeBinding: {
    search: { providerID: "tavily", credential: { source: "env", name: "TAVILY_API_KEY" } },
    fetch: { providerID: "http-fetch" },
  },
})
const runtime = createEmbeddedRuntime({ model, web })
const session = await runtime.createSession({ directory: process.cwd() })
```

没有 Web binding 时，`web_search` 和 `web_fetch` 默认不会进入模型工具目录。
凭据来源必须显式选择 `value`、`env` 或 `credential`；Nexum 不会扫描环境变量，
也不会在 Provider 之间静默 fallback。原始凭据只存在进程内绑定，不进入 Session
持久化、Prompt、事件或 Tool Result。

## 兼容性与适配性

发布产物是 ESM 包，每个公共 subpath 都会提供编译后的 JavaScript 和
TypeScript 类型声明。前端项目可以通过 Vite、Webpack、Rollup 等常见 ESM
打包器直接导入：

```ts
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

Chat Surface 的发布构建目标为 Chrome 61、Edge 16、Firefox 60 和 Safari 11，
浏览器运行时不需要安装 Bun。组件的类型文件会随发布包一起放在 `dist/`
中，`exports` 同时提供 `import` 和 `types` 入口。

当前 Runtime、Server 和 CLI 的发布运行时要求为 Bun `>=1.4.4`。它们使用了
Bun 专属的 HTTP、SQLite、进程执行和 CLI 入口能力，因此当前
`nexum-ai/server` 和 `nexum` 命令不能直接在普通 Node.js 运行时启动；不要
把“前端 ChatSurface 可以被浏览器项目导入”理解成“Server 已经兼容 Node.js”。

ChatSurface 面向宿主适配设计：宿主可以传入 Server 地址或自定义
`ChatProtocolAdapter`，强制使用 `light`/`dark` 主题，隐藏标题栏，并通过
CSS 变量覆盖样式。组件会根据容器宽度自动调整操作区，在窄容器中允许分成
两行，不需要引入内部 Test Workbench。

### ChatSurface 的认证请求标准

创建 `ChatProtocolAdapter` 时传入宿主侧的认证 `fetch`。适配器发出的所有
请求，包括权限策略的读取和更新，都会使用这个 fetcher。注入 Access Token
时要保留调用方已有的请求头：

```ts
import type { NexumFetch } from "nexum-ai/client"
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const authenticatedFetch: NexumFetch = async (input, init) => {
  const headers = new Headers(init?.headers)
  headers.set("Authorization", `Bearer ${await getAccessToken()}`)
  return globalThis.fetch(input, { ...init, headers })
}

const adapter = createChatProtocolAdapter({
  baseUrl: "https://api.example.com",
  fetch: authenticatedFetch,
})
```

不传入 `fetch` 时，Nexum 会回退到 `globalThis.fetch`，保持默认行为。认证
Token、租户请求头、链路追踪和其他宿主侧传输能力，都应统一放在这个 fetcher
边界中处理。

### Session 扩展上下文与 Plugin Hook

产品创建 Session 时可以传入一个 JSON 兼容对象。Nexum 会保存并原样透传给
当前 Session 中已激活的 Plugin Hook；Nexum 不定义或解释 `tenant`、`user`、
`project`、计费维度等字段，也不负责计算 token 消耗：

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  extensionContext: {
    tenant: { key: "tenant-a" },
    project: { key: "project-a" },
    product: "craft",
  },
})
```

Plugin 通过 `nexum.plugin-hook.v1` 导出声明 Hook，并接收带版本的事件对象，
其中包含 `sessionID`、未被 Nexum 拆解的 `extensionContext` 和事件 `data`。
是否统计用量、如何按业务维度聚合、是否发送到其他系统，由 Plugin 或产品自行
决定。Nexum 只提供事件传输和失败隔离边界；Hook 失败不会导致 Agent 运行失败。
接入方先阅读 [Plugin 接入指南](docs/zh-CN/capabilities/plugin-integration.md)，
完整的 Manifest 和控制面约定见 [Plugin 能力文档](docs/capabilities/plugins.md)。

## 全局角色提示词与 Session 提示词

Nexum 将两层提示词分开管理：

| 层级 | 作用范围 | 使用方式 |
| --- | --- | --- |
| 全局角色提示词 | Runtime 级默认行为，所有模型调用共享 | `client.experimental.nexum.rolePrompt.update({ prompt })` |
| Session 提示词 | 只对当前选中的 Session 生效 | ChatSurface 顶部入口，或 `client.experimental.nexum.session.update({ sessionID, sessionPrompt })` |

稳定的默认要求，例如“使用中文回答”或“作为谨慎的编码助手”，适合放在
全局角色提示词中。只针对某个任务的要求，例如“只总结这个仓库”或“最终答案
使用表格”，适合放在 Session 提示词中。Session 提示词不会覆盖全局角色提示词，
而是作为额外的 Session 级指令参与模型上下文。

### 在 ChatSurface 中编辑 Session 提示词

将已有 Session 的 ID 传给 `ChatSurface`，并保留标题栏：

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function AgentPanel(props: { sessionID: string; serverUrl: string }) {
  return (
    <ChatSurface
      sessionID={props.sessionID}
      client={{ baseUrl: props.serverUrl }}
      title="项目助手"
    />
  )
}
```

在顶部右侧的 Session 提示词入口中：

1. 点击入口，查看当前 Session 已保存的提示词。
2. 输入或修改提示词，然后点击“保存”。
3. 点击“清除”，或清空编辑框后保存，即可移除 Session 提示词。

保存请求进行期间会禁用重复操作；保存失败时会保留草稿并允许重试；按
`Escape` 或点击面板外部不会静默丢弃未保存的修改。`showHeader={false}` 会隐藏
这个入口；如果宿主提供自己的控制区，可以直接使用下面的 Client API。

### 通过 Client 创建、更新和清除

创建 Session 时可以传入可选的 `sessionPrompt`。后续通过同一个 Session 更新接口
修改；传入 `null` 表示清除：

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  name: "项目助手",
  sessionPrompt: "只输出结论，并列出可执行的下一步",
})

await client.experimental.nexum.session.update({
  sessionID: session.id,
  sessionPrompt: "先检查测试，再给出修复建议",
})

await client.experimental.nexum.session.update({
  sessionID: session.id,
  sessionPrompt: null,
})
```

### 自定义 Surface Adapter

默认的 `ChatProtocolAdapter` 已经把编辑器映射到 Session 更新接口。自定义 Adapter
可以显式实现这个可选能力：

```ts
import { ChatSurface } from "nexum-ai/chat-surface"
import { Nexum } from "nexum-ai/client"
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

export function AgentPanel(props: { sessionID: string; serverUrl: string }) {
  const client = Nexum.make({ baseUrl: props.serverUrl })
  const adapter = {
    ...createChatProtocolAdapter({ baseUrl: props.serverUrl }),
    updateSessionPrompt: async ({ sessionID, sessionPrompt }) => {
      await client.experimental.nexum.session.update({ sessionID, sessionPrompt })
    },
  }

  return <ChatSurface sessionID={props.sessionID} adapter={adapter} title="项目助手" />
}
```

如果自定义 Adapter 没有提供 `updateSessionPrompt`，ChatSurface 仍可读取当前值，
但编辑器会显示为只读。完整接入边界见[Chat Surface 案例](docs/zh-CN/examples/chat-surface.md)、
[Session 会话能力](docs/zh-CN/capabilities/session.md)和
[Surface Adapter API](docs/zh-CN/modules/nexum-surface-adapter.md)。

## 使用 Subagent 子代理

上文[亮点速览](#亮点速览)中的录屏完整展示了这一流程:任务委派、
子代理实时状态和结果回收,全部发生在 ChatSurface 中。

Subagent 是由当前主 Agent 委派出去的独立子 Session,适合处理可以拆分、可以
并行或需要单独上下文的工作，例如前端实现、测试补充、文档整理和代码审查。
用户不需要学习新的命令，也不需要输入 `@subagent`；直接用自然语言告诉主 Agent
要委派什么任务即可：

```text
请启动一个名为“前端实现”的子代理，负责实现登录页面，完成 UI、接口接入和测试。
完成后汇报结果。
```

如果希望子代理继承当前 Session 的对话历史和任务上下文，可以明确说明：

```text
请基于当前会话上下文 fork 一个“质量检查”子代理，检查刚才的实现并补充测试。
```

主 Agent 会在 Subagent Runtime 已配置且任务适合委派时，通过模型工具调用启动子代理。
这不是 Application 层通过固定关键词直接匹配，也不是 Skill mention；模型会调用：

- `subagent`：创建一个独立子代理。
- `subagent_fork`：复制当前 Session 历史后创建子代理。
- `subagent_collect`：在需要时读取已完成子代理的持久化最终结果。

启动后，主聊天消息流会出现任务 receipt，右侧会显示多个子代理及其状态。点击某个
子代理后，会打开只读的完整 child Session 交互过程，包括用户任务、Agent 回复、
思考、工具调用和工具结果；这个窗口没有输入框，继续任务或补充要求仍通过主 Agent
的自然语言请求完成。运行中的子代理如果触发权限请求，用户可以在详情窗口中处理。

如果宿主没有配置 Subagent Runtime，主 Agent 不会获得这些工具，右侧子代理面板也
不会出现；仅仅发送自然语言并不能绕过 Runtime 配置或权限策略。

## 手把手构建一个完整 Agent 应用

如果你是第一次使用 Nexum，建议先完成这个案例：后端使用 SQLite 保存数据，Server 提供 HTTP/SSE，前端使用 Nexum 的 Client、Surface Adapter 和 Chat Surface 展示聊天界面。

完整案例见[手把手构建一个完整 Agent 应用](docs/zh-CN/examples/full-stack-chat.md)。教程会从 SQLite 后端开始，逐步讲解 Server、Client 和 Chat Surface；Session 的查询、切换、历史、重命名、删除、取消和继续统一见 [Session 会话能力](docs/zh-CN/capabilities/session.md)。

## 启动服务时配置普通模型和多模态模型

本地 Server 从 `model-config.json` 读取模型注册表。默认路径是
`.nexum/model-config.json`，也可以通过 `NEXUM_MODEL_CONFIG_FILE` 覆盖。默认
任务模型建议配置为 `llm`。用户上传图片时，Runtime 会先选择
`kind: "multimodal"` 且包含 `vision` 能力的模型进行解析，再把规范化后的
文字交给默认任务模型；如果没有符合条件的模型，会返回
`NEXUM_MULTIMODAL_UNSUPPORTED`，不会启动本次图片任务。

服务启动前可以创建 `.nexum/model-config.json`：

```json
{
  "version": 2,
  "defaultModelID": "coding",
  "models": [
    {
      "id": "coding",
      "kind": "llm",
      "capabilities": ["text", "streaming", "tool_calling"],
      "baseUrl": "https://api.example.com/v1",
      "model": "coding-model",
      "credentialRef": "CODING_MODEL_API_KEY"
    },
    {
      "id": "vision-parser",
      "kind": "multimodal",
      "capabilities": ["text", "vision", "streaming"],
      "baseUrl": "https://vision.example.com/v1",
      "model": "vision-model",
      "credentialRef": "VISION_MODEL_API_KEY"
    }
  ]
}
```

启动时把凭据引用对应的环境变量提供给 Server 进程：

```bash
export CODING_MODEL_API_KEY="your-coding-key"
export VISION_MODEL_API_KEY="your-vision-key"
export NEXUM_MODEL_CONFIG_FILE="$PWD/.nexum/model-config.json"
bun run dev:server
```

服务启动后，也可以通过 `PUT /api/experimental/nexum/models` 新增或更新模型，
再通过 `PUT /api/experimental/nexum/models/{id}/default` 选择默认任务模型。受信任
的后端配置可以直接使用 `credential`，但更推荐使用 `credentialRef`；API 不会返回
凭据原文。DOCX 和 PDF 的文字由 Chat Surface 在发送前提取；CSV 和 XLSX 会在浏览器端
按工作表转换为 TSV 文本后交给普通任务模型，表格内嵌图片和图表目前暂不解析，PDF
内嵌图片也暂不解析。完整契约见[模型运行时能力](docs/zh-CN/capabilities/model-runtime.md)和
[Runtime API](apis/zh-CN/nexum.md)。

## Nexum 解决什么问题

一个 Agent 应用通常同时包含几类变化速度不同的内容：

- Coding Loop、Session、上下文压缩、权限和 Skill 调用等运行语义；
- 模型、文件系统、Shell、数据库、事件总线和 MCP 等环境能力；
- HTTP、SSE、进程内调用等传输边界；
- Web、Desktop、TUI、CLI 或业务系统等交互呈现。

如果这些内容全部放在同一层，替换一个 UI 会牵动 Agent Loop，替换存储会影响协议，测试也只能依赖完整应用启动。Nexum 的做法是把它们拆成可以独立理解、测试和替换的组合单元：Core 负责语义，Persistence/Integrations 负责环境，Application 负责编排，Protocol/Client/Server 负责外部边界，Surface 负责呈现。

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
- **Memory**：可替换的 Memory Port 和默认 Persistence 实现；
- **Event 与 Protocol**：JSON Envelope、能力发现、事件序列、SSE 和稳定错误；
- **持久化与恢复**：Session、消息、交互、事件、权限和执行状态可保存并在重启后恢复。

这些能力可以用于编码 Agent、企业内部助手、自动化工作台、长任务执行器、终端 Agent 或嵌入式聊天组件。UI 不需要复制这些状态机，只需要消费 Protocol/Client 暴露的状态和事件。

## 怎么组合

Application 提供默认 Runtime Composer。不要从零开始拼接所有模块，先从[组合案例目录](docs/zh-CN/examples/README.md)选择一种部署形态，再按需要替换 Model、Persistence、Host 或其他 Port。

| 组合案例                                                  | 主要模块                                                                                               | 适合场景                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------- |
| [进程内嵌入 Agent](docs/zh-CN/examples/embedded-runtime.md)     | `nexum-ai/application` + `nexum-ai/core` + Memory Persistence                                                | 在自己的程序里直接调用 Agent |
| [本地文件 Runtime](docs/zh-CN/examples/local-file-runtime.md)   | `nexum-ai/application` + File Persistence                                                                 | CLI、桌面端和单机应用        |
| [SQLite + HTTP/SSE](docs/zh-CN/examples/sqlite-http-runtime.md) | Application + SQLite + [Server](docs/zh-CN/modules/nexum-server.md) + [Client](docs/zh-CN/modules/nexum-client.md) | Web、多端和跨语言接入        |
| [聊天 UI](docs/zh-CN/examples/chat-surface.md)                  | [Client](docs/zh-CN/modules/nexum-client.md) + [Protocol](docs/zh-CN/modules/nexum-protocol.md) + Chat Surface     | 快速嵌入聊天界面             |

每个案例都会解释代码中的参数、数据如何流动，以及下一步应该查哪个模块或协议文档。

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

### 包职责

| 包                                                                     | 所在边界     | 负责什么                                                                                            | 典型选择                       |
| ---------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------- | ------------------------------ |
| [`nexum-ai/core`](docs/zh-CN/modules/nexum-core.md)                             | 运行时基础   | Coding Loop、Session、Permission、Question、Context、Skill、Memory/Host/Model/Store Port 和领域错误 | 所有 Runtime 的核心            |
| [`nexum-ai/persistence`](docs/zh-CN/modules/nexum-persistence.md)               | 持久化契约   | `NexumPersistence`、Store 组合契约和事件 Hub Port，不包含具体存储                                   | 自定义持久化实现的公共边界     |
| [`nexum-ai/persistence/memory`](docs/zh-CN/modules/nexum-persistence-memory.md) | 持久化实现   | 进程内内存 Store，不创建文件或数据库                                                                | 嵌入式运行、快速测试           |
| [`nexum-ai/persistence/file`](docs/zh-CN/modules/nexum-persistence-file.md)     | 持久化实现   | 本地 JSON 文件 Store，支持数据目录和原子写入                                                        | CLI、本地单机运行              |
| [`nexum-ai/persistence/sqlite`](docs/zh-CN/modules/nexum-persistence-sqlite.md) | 持久化实现   | SQLite Store、Schema 初始化、事务和重启恢复                                                         | Web/Server、真实持久化测试     |
| [`nexum-ai/persistence/postgres`](docs/zh-CN/modules/nexum-persistence-postgres.md) | 持久化实现预览 | PostgreSQL 连接池、启动 migration 和并发 Session 持久化                                         | 生产 Server，尚未发布         |
| [`nexum-ai/integrations`](docs/zh-CN/modules/nexum-integrations.md)             | 外部集成     | OpenAI-compatible Model、本地 Host、目录校验、项目上下文、Skill 文件来源和 MCP                      | 替换模型、执行环境或 MCP SDK   |
| [`nexum-ai/application`](docs/zh-CN/modules/nexum-application.md)               | 应用编排     | Skill Registry、Tool Registry、Question Broker、Configured Coding Loop 和 Runtime Composer          | 创建完整 Runtime               |
| [`nexum-ai/protocol`](docs/zh-CN/modules/nexum-protocol.md)                     | 协议模型     | `nexum.runtime.v1`、JSON Envelope、能力、Session、交互和事件模型                                    | 实现其他语言或传输绑定         |
| [`nexum-ai/client`](docs/zh-CN/modules/nexum-client.md)                         | 协议消费     | HTTP 请求、响应校验、错误归一化和 SSE 消费                                                          | Web、CLI、桌面端和自定义客户端 |
| [`nexum-ai/server`](docs/zh-CN/modules/nexum-server.md)                         | 协议绑定     | 将已组合 Runtime 暴露为 HTTP/SSE，负责路由、错误边界和事件投递                                      | 独立本地服务或应用后端         |
| [`nexum-ai/surface-adapter`](docs/zh-CN/modules/nexum-surface-adapter.md)       | Surface 适配 | `ChatProtocolAdapter`、聊天操作和协议错误归一化                                                     | 复用聊天协议接入不同 UI        |
| [`nexum-ai/chat-surface`](docs/zh-CN/modules/nexum-chat-surface.md)             | UI 组件      | 可嵌入聊天组件、聊天交互和 Web Component                                                            | 在应用内嵌入聊天体验           |
| `nexum-test`                                                                       | 内部 Demo    | 完整演示工作台，并通过 `import` 引入 `ChatSurface`                                          | 仓库内验证，不作为生产依赖     |
| `nexum-ai/cli`                                                            | 终端 Surface | REPL、思考动画、交互问答和管理面命令                                                                | 终端 Agent                     |
| 仓库内部验证组合                                                       | 验证组合     | Server、Runtime、Client 和 Surface 的跨层 POC 与持久化恢复验证                                      | Test Workbench，不作为生产依赖 |

Persistence 实现的细节见 [`nexum-ai/persistence/memory`](docs/zh-CN/modules/nexum-persistence-memory.md)、[`nexum-ai/persistence/file`](docs/zh-CN/modules/nexum-persistence-file.md)、[`nexum-ai/persistence/sqlite`](docs/zh-CN/modules/nexum-persistence-sqlite.md) 和[PostgreSQL 实现预览](docs/zh-CN/modules/nexum-persistence-postgres.md)。每个主要模块的实现边界见[模块文档索引](docs/zh-CN/modules/README.md)。

### 依赖方向

```text
nexum-ai/persistence/* ──> nexum-ai/persistence ──> nexum-ai/core
nexum-ai/integrations ─────────────────────────> nexum-ai/core
nexum-ai/application ──> nexum-ai/core + persistence/* + integrations
nexum-ai/protocol       纯协议模型，不依赖 Runtime 实现
nexum-ai/client ───────> nexum-ai/protocol
nexum-ai/server ───────> nexum-ai/core + nexum-ai/application + nexum-ai/protocol
nexum-ai/surface-adapter ──> nexum-ai/client
nexum-ai/chat-surface ─────> nexum-ai/surface-adapter
nexum-ai/cli ──────────────> nexum-ai/surface-adapter + nexum-ai/client
Test Workbench ────────> Application + Server + Client + Core
```

依赖方向的核心原则是：Core 不导入实现包；Persistence 和 Integrations 通过 Port 实现环境能力；Application 负责组合；Client 不依赖 Core 或 Server；Surface 不复制 Agent Loop。

## 什么时候替换哪个模块

| 需求                                  | 组合建议                                                            |
| ------------------------------------- | ------------------------------------------------------------------- |
| 只想测试 Coding Loop 或嵌入一个 Agent | [进程内嵌入 Agent](docs/zh-CN/examples/embedded-runtime.md)               |
| 需要本地 CLI 和可查看的运行状态       | [本地文件 Runtime](docs/zh-CN/examples/local-file-runtime.md)             |
| 需要服务重启后恢复 Session 和事件     | [SQLite + HTTP/SSE](docs/zh-CN/examples/sqlite-http-runtime.md)           |
| 使用企业模型网关                      | 注入自己的 `ModelPort` 或 Provider Catalog                          |
| 限制文件和 Shell 能力                 | 注入自己的 `HostPort`/Sandbox，并保留 Core Permission               |
| 使用远程数据库或事件总线              | 实现 `nexum-ai/persistence` 的 Store/Event Port                        |
| 换成另一种 UI                         | [接入聊天 UI](docs/zh-CN/examples/chat-surface.md) 或复用 Protocol/Client |

适配器只负责把 Core Port 接到外部技术。Permission Policy 是 Core 的领域策略；Skill Registry、Tool Registry 和 Question Broker 是 Application 服务，不应被误认为 Persistence 或 Integrations 的实现细节。

## 事件和交互模型

Core 产生运行事实，Protocol 表达事实，Surface 决定呈现：

| 运行事实         | 协议事件                             | Surface 表现           |
| ---------------- | ------------------------------------ | ---------------------- |
| 模型产生文本     | `assistant.text`                     | 流式文本消息           |
| 模型请求工具     | `tool.request`                       | 工具调用卡片           |
| 工具返回结果     | `tool.result`                        | 执行结果或折叠详情     |
| 需要用户授权     | `permission.requested`               | 权限确认卡片           |
| 需要用户补充信息 | `question.request`                   | 反问卡片，暂停后续工具 |
| 上下文正在压缩   | `context.compaction.*`               | 上下文状态条           |
| Skill 被激活     | `skill.activated`                    | Skill 活动卡片         |
| Session 到达终态 | `session.completed/failed/cancelled` | 完成、失败或取消状态   |

长任务的输入、事件序列、权限等待、Question 暂停、上下文压缩和终态都可以通过协议观察和恢复。详细生命周期见[Session 文档](docs/zh-CN/capabilities/session.md)、[事件文档](docs/zh-CN/capabilities/events.md)、[Question 协议](docs/zh-CN/ui/question.md)和[Permission 协议](docs/zh-CN/ui/permission.md)。

## 文档

从 [Nexum 文档中心](docs/zh-CN/README.md) 开始。文档中心按新手入门、Session/事件等运行能力、模块 API 参数、HTTP/SSE 协议和架构说明组织内容。

如果你已经知道要调用哪个模块，也可以直接查看[模块文档索引](docs/zh-CN/modules/README.md)；如果要做跨语言或自定义 UI 集成，查看[完整 Runtime API](apis/zh-CN/nexum.md)；如果在做 Web 界面的响应式布局或明暗主题适配，查看[样式与主题适配](docs/zh-CN/ui/theming.md)。

## 项目状态

当前仓库已经具备可独立组合的 Core、Persistence、Integrations、Application、Protocol、Server、Client 和 Surface；Test Workbench、文件持久化、SQLite 持久化、HTTP/SSE、CLI、权限、Question、Skill、MCP 和执行恢复均有对应实现或验证入口。Nexum 仍处于持续演进阶段，新增能力优先通过 Port、Protocol 和可替换模块接入，避免把宿主 UI 或具体供应商绑定进 Core。

## License

MIT
