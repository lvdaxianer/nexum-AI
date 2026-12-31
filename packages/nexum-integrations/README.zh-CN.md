# Nexum Integrations

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Integrations 是环境能力适配层，发布入口为 `nexum-ai/integrations`。它提供 OpenAI-compatible Model、本地 Host、目录校验、项目上下文、Skill 文件来源、MCP 连接器，以及 `nexum-ai/web` 的搜索和 Fetch Provider。

模型适配器继续放在同一个 `@nexum/integrations` 包中，通过
`@nexum/integrations/model-adapters/*` subpath 暴露。Core 定义协议中立的
Model Port、Adapter、Preset、能力和模态；内置 profile 提供 9 个官方适配器和 50 个
模型 preset，覆盖 OpenAI、Anthropic、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、
Mistral、Gemini，用户配置 credential 引用即可在运行时激活。

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
## 模型容量参数

模型 preset 提供 `contextWindow`（总上下文容量）和可选的
`maxOutputTokens`（已核实的最大输出容量）。这两个字段属于模型元数据，不等同于
Messages 协议的 `maxTokens`；后者默认是 `8,192`，并序列化为上游的 `max_tokens`。
详见[模型适配器容量参数参考](../../docs/capabilities/model-adapters.zh-CN.md)。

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

目录不返回 API Key、credential 或上游地址。模型条目使用
`presetSource: "built-in" | "overridden" | "user-defined"` 区分内置 preset、
用户覆盖和自定义模型；用户也可以注册自己的 Adapter，而不需要新增 npm 包。

联网 Provider 包括 `DeepSeekSearchProvider`、`TavilySearchProvider`、`ExaSearchProvider`、`SearXNGSearchProvider` 和安全边界保护的 `HttpWebFetchProvider`。它们实现 Web 模块的统一契约，不改变模型看到的 `web_search`/`web_fetch` schema；凭据由 Runtime/Session Web Binding 显式传入。

```bash
npm install nexum-ai
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```

Application 会把这些适配器注入 Core Runtime。Integrations 不负责 Persistence、Session 编排或 UI；替换模型网关、文件系统边界、MCP Transport 时在这里实现或选择适配器。

运行约束：API key、工作目录、Shell 权限和 MCP 凭据由宿主安全配置；不要把凭据写入模型配置回显或前端包。

仓库内开发：`bun test --cwd packages/nexum-integrations`、`bun run --cwd packages/nexum-integrations typecheck`。

## 1.4.0 新增与变更能力

- `nexum-ai/integrations` 导出四种 normalized Browser Adapter 工厂：`createPlaywrightMcpBrowserAdapter`（`playwright-mcp`）、`createChromeDevToolsBrowserAdapter`（`chrome-devtools`）、`createBrowserUseMcpBrowserAdapter`（`browser-use-mcp`）、`createBrowserbaseBrowserAdapter`（`browserbase`），以及 `BrowserbaseTransport` 类型。
- Adapter 只能由宿主显式选择，不做 Provider 自动切换或本地浏览器 fallback。MCP-backed Adapter 复用现有 `McpPort`/MCP Registry，不建第二套注册表，也不改变 Passthrough 工具名。
- 模型适配器（`chat-completions`、`messages`、`responses`）将网络、认证、超时、限流和上游故障归类为稳定错误码，保留脱敏后的 Provider 诊断并隐藏凭据。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
