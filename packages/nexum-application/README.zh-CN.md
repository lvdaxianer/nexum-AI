# Nexum Application

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Application 是 Nexum 的 Runtime Composer。源码 workspace 名称是 `@nexum/application`，发布后通过 `nexum-ai/application` 使用；用户只需要安装一个 `nexum-ai` 包。

```bash
npm install nexum-ai
```

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import type { ModelPort } from "nexum-ai/core"

declare const model: ModelPort
const runtime = createEmbeddedRuntime({ model, defaultAgentMode: "plan" })
const session = await runtime.sessionService.create({
  directory: process.cwd(),
  name: "demo",
  mode: "build",
})
await runtime.codingLoop.run({ sessionID: session.sessionID, text: "检查当前项目" })
```

它把 Core、Persistence 和 Integrations 组合成可运行 Runtime。快速嵌入使用 `createEmbeddedRuntime`，本地文件运行使用 `createLocalRuntime`，SQLite/服务端恢复使用 `createSqliteRuntime`；也可以通过 `NexumRuntimeOptions` 注入自己的 Model、Host、Permission、Store、`defaultAgentMode` 或初始 `locale`。Runtime 的 `localeStore` 支持动态切换，但切换只作用于之后创建的 Session；已有 Session 使用创建时保存的 Prompt Profile。Runtime 默认模式同样只作用于未显式指定 mode 的新 Session，Session 创建参数优先级更高。

Browser 是显式 opt-in 模块。未设置 `browser` 时，Runtime 不创建 Browser Session、Browser Tool 或额外 MCP 连接。需要标准化 Browser Tool 时，在 `browser.adapterRegistry` 注册适配器，并用 `adapterSelection` 选择唯一 Provider；`normalized` 模式只向模型暴露 Nexum Browser Contract。需要保留某个 MCP 的原始工具时，使用 `browser.passthrough`，它会按 `serverID` 和可选 `scope` 过滤工具。完整配置和生命周期说明见 [`Browser Runtime`](../../docs/capabilities/browser.zh-CN.md)。

Skill 可以在 `SKILL.md` frontmatter 中声明 `tools`，宿主通过 `skillToolProviders` 注册对应的本地、MCP 或 HTTP Provider。Provider 只在当前 Session 的模型请求需要解析 Tool catalog 时懒加载；Persistence 只保存 binding 元数据，不保存执行函数、连接对象或凭据。完整示例见 [`Skill Session Tool`](../../docs/examples/session-tool-runtime.zh-CN.md)。

Runtime 只使用一个受控 `skillRoot`：未传入时默认为当前运行用户的家目录，显式传入时必须是绝对路径；Global Skill 位于 `<skillRoot>/.nexum/skills`，Session Skill 位于 `<skillRoot>/.nexum/sessions/<sessionID>/skills`。注册参数中的 `path` 是调用方提供的源目录绝对路径，Runtime 只在注册或更新时读取并复制到受控目录，后续激活使用受控副本。内置 Skill 通过 `builtins: [{ name, path }]` 显式安装，不再自动扫描项目目录。

Plugin Hook 使用 Session 级扩展上下文作为产品适配边界。创建 Session 时传入一个 JSON 对象，Runtime 会把它原样传给当前 Session 激活的 `nexum.plugin-hook.v1` Hook。Application 不解释对象字段，也不实现 token 统计、计费或租户聚合；这些行为由接入方自己的 Plugin 实现。Hook 失败会记录诊断，但不会中断宿主 Agent 运行。接入步骤见 [`Plugin 接入指南`](../../docs/capabilities/plugin-integration.zh-CN.md)，协议和示例见 [`Plugin 能力`](../../docs/capabilities/plugins.zh-CN.md)。

Application 不负责 UI 和 HTTP 传输。需要服务端时再组合 `nexum-ai/server`，需要客户端时组合 `nexum-ai/client`；持久化实现见 `nexum-ai/persistence/memory`、`nexum-ai/persistence/file` 和 `nexum-ai/persistence/sqlite`。

## 子代理 Runtime

Application 通过 Core 的 `NexumSubagentCoordinator` 组合子代理能力，默认注册
`subagent` 和 `subagent_fork` 两个本地 Tool。Tool 只负责校验并异步提交
activation receipt；子代理目录、父子关系、并发限制、幂等键、取消和恢复由
Core 负责，子代理自己的事件仍写入 child Session，而父 Session 只接收安全的
`subagent.*` summary event。

从用户视角看，Subagent 通过主 Agent 的自然语言委派使用。用户可以直接说
“请启动一个前端子代理，负责实现登录页面并补充测试”；模型在看到已注册的
`subagent` Tool 后会生成 `name` 和 `text` 参数并请求 Application 激活子代理。
如果任务需要当前 Session 的历史上下文，用户可以说“基于当前会话 fork 一个
质量检查子代理”，主 Agent 会选择 `subagent_fork`。Application 负责工具参数
校验，Core 负责父子关系、并发、取消和恢复；这不是固定关键词匹配，也不需要
`@subagent` 语法。

子代理完成后，用户可以在 ChatSurface 的消息流和右侧列表观察状态，并点击条目
查看 child Session 的完整只读交互过程。详情窗口不提供输入框；后续要求仍然
通过父 Session 的自然语言请求发送。

`createLocalRuntime`、`createSqliteRuntime` 和 `createPostgresRuntime` 使用对应
Persistence 的子代理 Store。启动时 Application 会异步扫描 `starting`/`running`
条目并执行有限次数恢复；不可继续或超过尝试次数的条目会变成 `inactive`，不会
把父 Session 标记为失败。恢复是 best-effort 的后台动作，不会阻塞 Server 就绪。

依赖方向保持为 Schema → Core/Protocol → Server；Application 只做组合，Client
和 ChatSurface 通过 Protocol/Client 的 API 操作子代理，不直接依赖 Core、Store
或 child transcript。

运行约束：`model`、工作目录和敏感能力由宿主提供；生产服务应使用可恢复的文件或 SQLite Persistence，不要把内存状态当作重启恢复方案。

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
## Plugin 模型流

Plugin 的模型服务提供 `NexumPluginModelPort.stream`，返回协议中立的异步增量：`reasoning`、`text` 和 `completed`。需要完整可观测性的 Plugin 应消费 `stream`；`complete` 仍作为兼容已有集成的便捷收集器。宿主会把 Provider 返回的真实非空 reasoning 增量转发出来，并将对应的 `plugin.model.*` 事件发布到与主 Agent 共用的 Session 事件流。Plugin 不得用自己生成的摘要替代 Provider reasoning。

```ts
for await (const chunk of context.services.model.stream({
  purpose: "task-analysis",
  messages,
  runID: input.runID,
  executionID: input.executionID,
})) {
  if (chunk.type === "reasoning") observe(chunk.content)
  if (chunk.type === "text") collect(chunk.content)
}
```

如果 Provider 没有返回 reasoning 增量，宿主会发布 `plugin.model.reasoning.unavailable`，不会臆造思考过程。UI 通过 `plugin.model.*` 事件类型和 `data.pluginID`，即可把 Plugin 推理和主 Agent 事件放在同一页面展示，不需要新增抽屉或传输通道。

仓库内开发：`bun test --cwd packages/nexum-application`、`bun run --cwd packages/nexum-application typecheck`。

## 工具与按需加载

- **默认工作区工具**：Application 默认提供 `read`、`write`、`delete`、`list`、`search`，作用域限定在 Session 工作目录内，并受 Host Port 和 Permission Policy 约束（`read`/`list`/`search` 对应 `read` 权限，`write`/`delete` 对应 `write` 权限）。旧 `edit` 仅保留为兼容执行别名，不在默认模型目录中。
- **附件元信息按需工具**：将 `toolResolvers` 传给 `NexumRuntimeOptions`，或调用 `runtime.registerToolResolver(...)` 注册 `nexum-ai/function-calling/...` 下的 `createCsvToolResolver`、`createPdfToolResolver`、`createSpreadsheetToolResolver` 等 Factory。Runtime 在每次模型请求前按附件元数据（`ready` 状态、带点号后缀、MIME、大小）解析出当前 Session 隔离的工具目录，导入包本身不注入任何工具。
- **执行器与同名优先级**：预制 Factory 未配置 `dataSource` 时不贡献任何工具。宿主全局内置工具名（如内置 `attachment_search`/`attachment_read`）优先于同名的 Function Calling Group 或 Resolver 工具，因此参数 schema 不会随附件 ready 状态切换；Skill Session Tool 仍优先于全局工具。详见[本仓库 Function Calling 指南](../../packages/nexum-function-calling/README.zh-CN.md)。

## 1.4.0 新增与变更能力

- `NexumRuntimeOptions.browser` 为显式可选配置：`browser.adapterRegistry` + `browser.adapterSelection` 选择唯一 normalized Adapter；`browser.passthrough` 按 `serverID` 和可选 `scope` 暴露原始 MCP 工具。两者共用注入的同一个 MCP Registry；只有 Adapter 声明 `browser.navigate` 与 `browser.observe` 时才暴露 `browser_inspect_batch`。
- 编排执行快照投影为 `NexumOrchestrationState`，按进度指纹去重后发布 `orchestration.task.updated`（`{ planID, task, progress }`）。失败/阻塞依赖会把后继排队任务标为 `blocked`，并附带安全的 `activity` 与 `failureCode` 摘要。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
