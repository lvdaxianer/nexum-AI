# Nexum 快速入门

[English](QUICKSTART.md) · [简体中文](QUICKSTART.zh-CN.md) · [日本語](QUICKSTART.ja-JP.md) · [한국어](QUICKSTART.ko-KR.md) · [Español](QUICKSTART.es.md) · [Português (Brasil)](QUICKSTART.pt-BR.md) · [繁體中文](QUICKSTART.zh-TW.md)

本文介绍 Nexum 的安装、运行时配置和常见接入方式。想了解 Nexum 的定位、核心优势以及与 Pi、OpenCode、Claude Code 的对比，请返回[项目 README](README.zh-CN.md)。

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

完整入口和每个模块的使用说明见[模块文档索引](docs/modules/README.zh-CN.md)。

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
接入方先阅读 [Plugin 接入指南](docs/capabilities/plugin-integration.zh-CN.md)，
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

Runtime 始终保留内置默认角色提示词。它包含复杂任务识别、任务拆解和 subAgent
协作规则；通过 `rolePrompt.update` 设置的自定义全局角色提示词会作为额外的
Runtime 级 system message 追加，不会删除这些基础能力。这样自定义“使用中文”
或业务角色时，模型仍然可以理解复杂度并使用 `subagent` 或 `subagent_fork`。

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
但编辑器会显示为只读。完整接入边界见[Chat Surface 案例](docs/examples/chat-surface.zh-CN.md)、
[Session 会话能力](docs/capabilities/session.zh-CN.md)和
[Surface Adapter API](docs/modules/nexum-surface-adapter.zh-CN.md)。

## 使用 Subagent 子代理

上文[亮点速览](README.zh-CN.md#亮点速览)中的录屏完整展示了这一流程:任务委派、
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

完整案例见[手把手构建一个完整 Agent 应用](docs/examples/full-stack-chat.zh-CN.md)。教程会从 SQLite 后端开始，逐步讲解 Server、Client 和 Chat Surface；Session 的查询、切换、历史、重命名、删除、取消和继续统一见 [Session 会话能力](docs/capabilities/session.zh-CN.md)。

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
内嵌图片也暂不解析。完整契约见[模型运行时能力](docs/capabilities/model-runtime.zh-CN.md)和
[Runtime API](apis/nexum.zh-CN.md)。

## 怎么组合

Application 提供默认 Runtime Composer。不要从零开始拼接所有模块，先从[组合案例目录](docs/examples/README.zh-CN.md)选择一种部署形态，再按需要替换 Model、Persistence、Host 或其他 Port。

| 组合案例                                                  | 主要模块                                                                                               | 适合场景                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------- |
| [进程内嵌入 Agent](docs/examples/embedded-runtime.zh-CN.md)     | `nexum-ai/application` + `nexum-ai/core` + Memory Persistence                                                | 在自己的程序里直接调用 Agent |
| [本地文件 Runtime](docs/examples/local-file-runtime.zh-CN.md)   | `nexum-ai/application` + File Persistence                                                                 | CLI、桌面端和单机应用        |
| [SQLite + HTTP/SSE](docs/examples/sqlite-http-runtime.zh-CN.md) | Application + SQLite + [Server](docs/modules/nexum-server.zh-CN.md) + [Client](docs/modules/nexum-client.zh-CN.md) | Web、多端和跨语言接入        |
| [聊天 UI](docs/examples/chat-surface.zh-CN.md)                  | [Client](docs/modules/nexum-client.zh-CN.md) + [Protocol](docs/modules/nexum-protocol.zh-CN.md) + Chat Surface     | 快速嵌入聊天界面             |

每个案例都会解释代码中的参数、数据如何流动，以及下一步应该查哪个模块或协议文档。

## 包职责

| 包                                                                     | 所在边界     | 负责什么                                                                                            | 典型选择                       |
| ---------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------- | ------------------------------ |
| [`nexum-ai/core`](docs/modules/nexum-core.zh-CN.md)                             | 运行时基础   | Coding Loop、Session、Permission、Question、Context、Skill、Memory/Host/Model/Store Port 和领域错误 | 所有 Runtime 的核心            |
| [`nexum-ai/persistence`](docs/modules/nexum-persistence.zh-CN.md)               | 持久化契约   | `NexumPersistence`、Store 组合契约和事件 Hub Port，不包含具体存储                                   | 自定义持久化实现的公共边界     |
| [`nexum-ai/persistence/memory`](docs/modules/nexum-persistence-memory.zh-CN.md) | 持久化实现   | 进程内内存 Store，不创建文件或数据库                                                                | 嵌入式运行、快速测试           |
| [`nexum-ai/persistence/file`](docs/modules/nexum-persistence-file.zh-CN.md)     | 持久化实现   | 本地 JSON 文件 Store，支持数据目录和原子写入                                                        | CLI、本地单机运行              |
| [`nexum-ai/persistence/sqlite`](docs/modules/nexum-persistence-sqlite.zh-CN.md) | 持久化实现   | SQLite Store、Schema 初始化、事务和重启恢复                                                         | Web/Server、真实持久化测试     |
| [`nexum-ai/persistence/postgres`](docs/modules/nexum-persistence-postgres.zh-CN.md) | 持久化实现预览 | PostgreSQL 连接池、启动 migration 和并发 Session 持久化                                         | 生产 Server，尚未发布         |
| [`nexum-ai/integrations`](docs/modules/nexum-integrations.zh-CN.md)             | 外部集成     | OpenAI-compatible Model、本地 Host、目录校验、项目上下文、Skill 文件来源和 MCP                      | 替换模型、执行环境或 MCP SDK   |
| [`nexum-ai/application`](docs/modules/nexum-application.zh-CN.md)               | 应用编排     | Skill Registry、Tool Registry、Question Broker、Configured Coding Loop 和 Runtime Composer          | 创建完整 Runtime               |
| [`nexum-ai/protocol`](docs/modules/nexum-protocol.zh-CN.md)                     | 协议模型     | `nexum.runtime.v1`、JSON Envelope、能力、Session、交互和事件模型                                    | 实现其他语言或传输绑定         |
| [`nexum-ai/client`](docs/modules/nexum-client.zh-CN.md)                         | 协议消费     | HTTP 请求、响应校验、错误归一化和 SSE 消费                                                          | Web、CLI、桌面端和自定义客户端 |
| [`nexum-ai/server`](docs/modules/nexum-server.zh-CN.md)                         | 协议绑定     | 将已组合 Runtime 暴露为 HTTP/SSE，负责路由、错误边界和事件投递                                      | 独立本地服务或应用后端         |
| [`nexum-ai/surface-adapter`](docs/modules/nexum-surface-adapter.zh-CN.md)       | Surface 适配 | `ChatProtocolAdapter`、聊天操作和协议错误归一化                                                     | 复用聊天协议接入不同 UI        |
| [`nexum-ai/chat-surface`](docs/modules/nexum-chat-surface.zh-CN.md)             | UI 组件      | 可嵌入聊天组件、聊天交互和 Web Component                                                            | 在应用内嵌入聊天体验           |
| `nexum-test`                                                                       | 内部 Demo    | 完整演示工作台，并通过 `import` 引入 `ChatSurface`                                          | 仓库内验证，不作为生产依赖     |
| `nexum-ai/cli`                                                            | 终端 Surface | REPL、思考动画、交互问答和管理面命令                                                                | 终端 Agent                     |
| 仓库内部验证组合                                                       | 验证组合     | Server、Runtime、Client 和 Surface 的跨层 POC 与持久化恢复验证                                      | Test Workbench，不作为生产依赖 |

Persistence 实现的细节见 [`nexum-ai/persistence/memory`](docs/modules/nexum-persistence-memory.zh-CN.md)、[`nexum-ai/persistence/file`](docs/modules/nexum-persistence-file.zh-CN.md)、[`nexum-ai/persistence/sqlite`](docs/modules/nexum-persistence-sqlite.zh-CN.md) 和[PostgreSQL 实现预览](docs/modules/nexum-persistence-postgres.zh-CN.md)。每个主要模块的实现边界见[模块文档索引](docs/modules/README.zh-CN.md)。

## 依赖方向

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
| 只想测试 Coding Loop 或嵌入一个 Agent | [进程内嵌入 Agent](docs/examples/embedded-runtime.zh-CN.md)               |
| 需要本地 CLI 和可查看的运行状态       | [本地文件 Runtime](docs/examples/local-file-runtime.zh-CN.md)             |
| 需要服务重启后恢复 Session 和事件     | [SQLite + HTTP/SSE](docs/examples/sqlite-http-runtime.zh-CN.md)           |
| 使用企业模型网关                      | 注入自己的 `ModelPort` 或 Provider Catalog                          |
| 限制文件和 Shell 能力                 | 注入自己的 `HostPort`/Sandbox，并保留 Core Permission               |
| 使用远程数据库或事件总线              | 实现 `nexum-ai/persistence` 的 Store/Event Port                        |
| 换成另一种 UI                         | [接入聊天 UI](docs/examples/chat-surface.zh-CN.md) 或复用 Protocol/Client |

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

长任务的输入、事件序列、权限等待、Question 暂停、上下文压缩和终态都可以通过协议观察和恢复。详细生命周期见[Session 文档](docs/capabilities/session.zh-CN.md)、[事件文档](docs/capabilities/events.zh-CN.md)、[Question 协议](docs/ui/question.zh-CN.md)和[Permission 协议](docs/ui/permission.zh-CN.md)。
