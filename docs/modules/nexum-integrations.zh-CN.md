# `nexum-ai/integrations`

[English](nexum-integrations.md) · 简体中文 · [日本語](nexum-integrations.ja-JP.md) · [한국어](nexum-integrations.ko-KR.md) · [Español](nexum-integrations.es.md) · [Português (Brasil)](nexum-integrations.pt-BR.md) · [繁體中文](nexum-integrations.zh-TW.md)

源码模块：`@nexum/integrations`。用户安装唯一公共包 `nexum-ai` 后，从 `nexum-ai/integrations` 导入外部系统适配器。

状态：现状基线

权威来源：[`packages/nexum-integrations/src/index.ts`](../../packages/nexum-integrations/src/index.ts)、[`packages/nexum-integrations/README.md`](../../packages/nexum-integrations/README.md)

最后核对：2026-12-29

## 职责

`@nexum/integrations` 是 Core Port 的外部系统集成层。它把 OpenAI-compatible Model、本地 Host、目录边界、项目上下文、本地 Skill 来源和 MCP Transport 接入 Core，不负责 Persistence 或 Application 业务编排。

## 公开 API

入口 [`src/index.ts`](../../packages/nexum-integrations/src/index.ts) 导出：

- `createOpenAICompatibleModelPort`：把 Chat Completions SSE/JSON 响应映射为 Core `ModelChunk`，并分类网络、认证、限流、超时和上下文错误。
- `createLocalHostAdapter`、`createLocalDirectoryValidator`：提供工作目录内的文件/命令边界。
- `createHttpMcpAdapter`、`createStdioMcpAdapter`、`createMcpAdapter`：连接 MCP Transport。
- `createPlaywrightBrowserBackend`：提供本地 Playwright Browser Backend。
- `createPlaywrightMcpBrowserAdapter`：将已连接的 Playwright MCP Server 映射为标准化 Browser Backend。
- `createChromeDevToolsBrowserAdapter`：将宿主 CDP Transport 映射为 `chrome-devtools` 标准化 Browser Adapter。
- `createBrowserUseMcpBrowserAdapter`：将 browser-use MCP 的显式 Tool mapping 映射为 `browser-use-mcp` 标准化 Browser Adapter。
- `createBrowserbaseBrowserAdapter`：通过 `BrowserbaseTransport` 映射 Browserbase 远程 Session/Page 生命周期。
- `createNexumProjectContextPort`、`createLocalSkillSource`：提供项目上下文和本地 Skill 文件来源。

```ts
import { createLocalHostAdapter, createOpenAICompatibleModelPort } from "nexum-ai/integrations"

const host = createLocalHostAdapter()
const model = createOpenAICompatibleModelPort({ config: modelConfig })
```

| API                                        | 关键参数                | 返回值                    | 作用                            |
| ------------------------------------------ | ----------------------- | ------------------------- | ------------------------------- |
| `createOpenAICompatibleModelPort(options)` | `config`、请求/超时配置 | `ModelPort`               | 接入 OpenAI-compatible 模型服务 |
| `createLocalHostAdapter(options?)`         | 工作目录和执行边界      | `HostPort`                | 提供文件和 Shell 宿主能力       |
| `createLocalDirectoryValidator()`          | 无                      | `NexumDirectoryValidator` | 校验 Session 工作目录           |
| `createNexumProjectContextPort(options)`   | 项目目录和上下文来源    | `ProjectContextPort`      | 提供项目级上下文                |
| `createLocalSkillSource(options)`          | 可选 `skillRoot`（默认用户家目录） | `NexumSkillSource`   | 管理受控 Global/Session Skill 目录 |
| `createHttpMcpAdapter(options)`            | MCP URL、认证和请求配置 | `McpPort`                 | 连接 HTTP MCP Server            |
| `createStdioMcpAdapter(options)`           | 命令、参数和环境变量    | `McpPort`                 | 连接 stdio MCP Server           |
| `createPlaywrightBrowserBackend(options?)` | `headed`、Artifact Store | `NexumBrowserBackend` | 本地 Playwright Browser          |
| `createPlaywrightMcpBrowserAdapter(options)` | `McpPort`、Server ID、Artifact Store | `NexumBrowserAdapter` | Playwright MCP 标准化 Browser |
| `createChromeDevToolsBrowserAdapter(options)` | CDP Transport | `NexumBrowserAdapter` | Chrome DevTools 标准化 Browser，不提供本地 fallback |
| `createBrowserUseMcpBrowserAdapter(options)` | `McpPort`、Server ID、`credentialRef?` | `NexumBrowserAdapter` | browser-use MCP 的显式 mapping |
| `createBrowserbaseBrowserAdapter(options)` | `BrowserbaseTransport`、`credentialRef`、超时 | `NexumBrowserAdapter` | Browserbase 远程 Session/Page |

这三个新增 Adapter 都只支持 `normalized` 模式。Adapter 只保存
`credentialRef`，不保存 API Key、密码、Cookie、Storage 或 Authorization header；真实
凭据由宿主 Transport/Credential 边界解析。browser-use Adapter 只使用经过验证的
`tools/list` mapping，Browserbase Adapter 把 `workspaceID`、可选 `profileID` 和超时传给
Transport。任何未声明的能力都返回稳定的 `browser_unsupported_capability` 或
`browser_upstream_failed`，不会静默切换 Provider。

Playwright MCP 和 browser-use MCP Adapter 都是对现有 `McpPort` 的映射层：它们不注册
第二个 MCP Registry、不复制 OAuth/凭据状态，也不改变 Passthrough 的原始 Tool 名称。
只有显式选择 `normalized` 时，mapping 后的能力才以 `browser_*` 出现在 Tool catalog。

## 模型适配器 subpath

完整的 Provider 矩阵和配置说明见[模型适配器能力文档](../capabilities/model-adapters.zh-CN.md)。

模型集成面向协议和抽象。Core 只定义 Model Port、Adapter、Preset、能力和
输入/输出模态；具体传输可以替换。内置实现继续放在同一个 npm 包中，通过
subpath 暴露，不拆分新的 npm 包：

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

默认官方 profile 包含 OpenAI Responses、Anthropic Messages、DeepSeek 和
Moonshot/Kimi preset。目录只返回 `adapterID`、`presetID`、`modelType`、输入/输出
模态和能力等安全元数据，不返回 API Key 或上游地址。内置项标记为
`presetSource: "built-in"`；同一 preset 的本地配置会保留并标记为
`"overridden"`；完全自定义的适配器配置标记为 `"user-defined"`。

用户从目录选择模型后，只需在应用设置中提供 credential 引用；Runtime 会在
请求时解析真实凭据。缺少凭据时返回稳定的 `not_configured` 模型错误，并且不会
发起上游请求。用户也可以基于同一组 Core Port 自定义 Model Adapter 和 Protocol。

模型适配器的 `config` 决定 `baseUrl`、模型名称和凭据引用；它不会接收角色提示词。角色提示词由 Application 的 `rolePrompt` 注入，用户任务由 Coding Loop 的 `text` 传入。

Model 适配器只访问配置中的活动 `baseUrl`，请求凭据通过 Authorization 发送；错误摘要和日志必须脱敏。Host 适配器拒绝越出 Session 工作目录的路径。

## 端口映射与安全边界

| 集成                    | Core 端口                             | 约束                                    |
| ----------------------- | ------------------------------------- | --------------------------------------- |
| OpenAI-compatible Model | `ModelPort`                           | 流式增量、工具调用、错误分类和凭据脱敏  |
| Local Host/Directory    | `HostPort`、`NexumDirectoryValidator` | 工作目录边界和可读写校验                |
| Project Context         | `ProjectContextPort`                  | 提供项目级上下文，不拥有 Session 规则   |
| Local Skill Source      | `NexumSkillSource`                    | 发现本地 Skill 文件，不负责注册生命周期 |
| MCP                     | `McpPort`                             | 连接外部工具/资源/Prompt，不决定权限    |

权限、Skill 注册和 Runtime 组合由 Core/Application 负责，不能在 Integration 适配器中绕过这些边界。

外部适配产生的模型、工具和运行状态最终由 Server 映射到 [`apis/nexum.md`](../../apis/nexum.zh-CN.md)；本包不直接暴露 HTTP API。

## 依赖边界

Integrations 只依赖 Core；不能依赖 Persistence、Application、Server、Client 或 UI。它是可替换的外部系统适配器，Application 在 Runtime 创建时注入它。

## 修改同步清单

- 修改 Model 错误分类或流式解析：同步 [`docs/capabilities/model-runtime.md`](../capabilities/model-runtime.zh-CN.md)、API 错误说明和 Core/Application 测试。
- 修改目录/Host/MCP 边界：同步 [`docs/capabilities/context-and-history.md`](../capabilities/context-and-history.zh-CN.md)、Permission 文档和 Runtime 测试。
- 修改 Skill 来源：同步 [`docs/capabilities/skills.md`](../capabilities/skills.zh-CN.md) 与 Application Skill Registry 文档。

## 1.4.0 新增与变更能力

- `nexum-ai/integrations` 导出四种 normalized Browser Adapter 工厂：`createPlaywrightMcpBrowserAdapter`（`playwright-mcp`）、`createChromeDevToolsBrowserAdapter`（`chrome-devtools`）、`createBrowserUseMcpBrowserAdapter`（`browser-use-mcp`）、`createBrowserbaseBrowserAdapter`（`browserbase`），以及 `BrowserbaseTransport` 类型。
- Adapter 只能由宿主显式选择，不做 Provider 自动切换或本地浏览器 fallback。MCP-backed Adapter 复用现有 `McpPort`/MCP Registry，不建第二套注册表，也不改变 Passthrough 工具名。
- 模型适配器（`chat-completions`、`messages`、`responses`）将网络、认证、超时、限流和上游故障归类为稳定错误码，保留脱敏后的 Provider 诊断并隐藏凭据。

[Browser Runtime](../capabilities/browser.zh-CN.md)
