# Browser Runtime

[English](browser.md) · 简体中文 · [繁體中文](browser.zh-TW.md) · [Español](browser.es.md) · [日本語](browser.ja-JP.md) · [한국어](browser.ko-KR.md) · [Português (Brasil)](browser.pt-BR.md)

Browser 是 Nexum 的可选能力模块。它由 Core 的 Browser Contract、Application 的 Runtime/Tool Catalog 和 Integrations 的具体 Adapter 组成；不配置时不会创建浏览器、MCP 连接或 Browser Tool。所有 MCP-backed Browser Adapter 与 Passthrough 都复用 Application 注入的同一个 MCP Registry，不会为 Browser 另建连接注册表。

## Normalized Mode

`normalized` 模式把选中的 Provider 映射到统一 Browser Tool：`browser_snapshot`、`browser_inspect_batch`、`browser_navigate`、`browser_click`、`browser_fill`、`browser_press`、`browser_scroll`、`browser_wait`、`browser_screenshot`、`browser_console_messages`、`browser_network_requests`、`browser_request` 和 `browser_login`。Adapter 的 capability descriptor 决定实际出现在模型目录中的工具；未支持的能力不会假装可用，手动调用会返回 `browser_unsupported_capability`。

### 独立页面巡检批处理

`browser_inspect_batch` 是 Application 提供的高层入口，用于按 URL 顺序执行
`navigate -> observe`。它只在 Runtime 显式配置的 Adapter 同时声明
`browser.navigate` 和 `browser.observe` 时进入模型 Tool catalog；未显式配置能力时也不
会自动暴露该批处理入口。

批处理由 Core 调度器控制，默认边界为：每批最多 2 个逻辑项、6 秒时间预算、8 个
admission cost、每个失败项最多额外重试 1 次。单个 URL 的 admission cost 为 2（一次
导航和一次观察）；重试只作用于当前项，不重复计算 admission cost。一个工具调用可以
跨多个批次继续处理全部 URL，但会限制最多 32 个 URL、每个 URL 最长 2048 字符。

结果逐项返回 `completed`、`failed` 或 `pending`，并包含耗时、尝试次数和观察结果；
单项失败不会丢弃其他成功项，整体状态会反映 `completed`、`partial` 或 `failed`。
外部取消只保留尚未开始的项为 `pending`。URL 的用户名、密码、敏感查询参数和
Fragment 不会进入结果。

批处理不合并点击、填写、按键、登录或请求。依赖动态 observation 的状态型操作继续
使用现有单步 Tool，并必须携带最新 `observationID` 和 `revision`。

当前可选的标准化 Adapter 如下：

| Adapter ID | Provider | Backend | 说明 |
| --- | --- | --- | --- |
| `playwright-mcp` | Playwright MCP | `headless-remote` | 复用已连接的 MCP Server；基础动作和截图能力由 `tools/list` 决定 |
| `chrome-devtools` | Chrome DevTools Protocol | `cdp-attach` 或 Transport 声明的远程 Backend | 复用宿主提供的 CDP Transport，不创建本地 fallback |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | 只映射显式支持的 `browser_exec`、`browser_screenshot`、`browser_login` 等工具 |
| `browserbase` | Browserbase | `headless-remote` | 通过 `BrowserbaseTransport` 管理远程 Session/Page 生命周期 |

这三个新增 Adapter（`chrome-devtools`、`browser-use-mcp`、`browserbase`）都只提供
`normalized` 模式。Adapter 必须由宿主注册并由 `adapterSelection` 显式选择；不同
Provider 之间不会自动切换，也不会在远程调用失败时静默创建本地浏览器。

以 Playwright MCP 为例，MCP Transport 和凭据仍由宿主提供，Adapter 只引用已经连接的 `serverID`：

```ts
import { createNexumBrowserAdapterRegistry, createNexumBrowserArtifactStore } from "nexum-ai/core"
import { createEmbeddedRuntime } from "nexum-ai/application"
import { createPlaywrightMcpBrowserAdapter } from "nexum-ai/integrations"
import type { McpPort } from "nexum-ai/core"

declare const mcp: McpPort
const artifactStore = createNexumBrowserArtifactStore()
const adapter = createPlaywrightMcpBrowserAdapter({
  mcp,
  serverID: "playwright",
  artifactStore,
})
const adapters = createNexumBrowserAdapterRegistry({ adapters: [adapter] })

const runtime = createEmbeddedRuntime({
  browser: {
    adapterRegistry: adapters,
    adapterSelection: { adapterID: "playwright-mcp", mode: "normalized" },
    adapterRegistryOwnership: "owned",
    artifactStore,
  },
})
```

`adapterRegistryOwnership` 默认是 `borrowed`。只有 Registry 专属于当前 Runtime 时才设为 `owned`，这样 `runtime.close()` 会在关闭 Browser Session 和 Backend 后关闭 Registry；共享 Registry 不会被任意 Runtime 提前关闭。

每个 Browser Session 绑定 Workspace，并可选绑定 owner Session。删除 Nexum Session 时，Runtime 会清理该 owner 创建的 Browser Page/Session，再移除 MCP Session scope；关闭 Runtime 时会按同一边界释放剩余 Browser 资源。Browser Event 会通过 `browser.events` 进入 Runtime EventSink，截图等大内容通过 `NexumBrowserArtifactStore` 返回引用，不直接塞进普通事件。

### 诊断、请求和登录

- `browser_console_messages` 和 `browser_network_requests` 返回有界摘要，最多 500 条；文本最多 8 KiB，Network URL 会移除用户名、密码和敏感查询参数。
- `browser_request` 只允许 HTTP(S) 的 `GET`、`POST`、`PUT`、`PATCH`、`DELETE`，请求 body 最多 64 KiB，超时最多 30 秒；模型不能提交 `raw headers` 或敏感 Header，响应 Header 会脱敏，超限响应返回稳定错误。
- `browser_login` 只接受 `credentialRef`、可选 `loginURL` 和超时，不接受密码、Cookie、Storage 或 Token。真实凭据在宿主凭据边界解析，不进入 Prompt、Tool Result、事件或 Adapter 配置。
- 诊断、请求和登录都继续经过 Session/Workspace ownership 与 Browser Permission；能力未声明时不会暴露对应 Tool。

Adapter 配置只保存 `credentialRef`，例如 Browserbase 的配置需要宿主传入
`credentialRef: "browserbase/api-key"`，而不是 API Key 原文。browser-use MCP 的
`browser_login` 也必须匹配 Adapter 配置的 `credentialRef`。

## Passthrough Mode

当某个 MCP 尚未有标准化 Adapter，或者使用者需要完整的供应商自定义工具，可以只透传指定 Server：

```ts
const runtime = createEmbeddedRuntime({
  browser: {
    passthrough: {
      serverID: "browser-use",
      scope: { kind: "global" },
    },
  },
})
```

Passthrough 不把原始 MCP Tool 伪装成 Browser Contract，而是复用 MCP Registry 和 Session Tool Runtime。只有匹配 `serverID`、`scope` 和当前 Session 可见性的工具会进入目录；没有 `browser.passthrough` 配置时，普通 MCP 行为保持不变。

Passthrough 只改变 Browser 工具的暴露范围，不改变 MCP Server 的注册、OAuth、Credential Store、连接重试或 Tool Changed refresh 生命周期；它仍然调用现有 Registry 的 `listTools`/`callTool`。

## 安全与能力边界

- Adapter 选择由宿主配置，模型不能自行切换 Provider，也没有默认 fallback。
- 凭据、Cookie、Storage、Authorization header 和 MCP Transport 不进入 Browser Adapter 配置；它们继续由宿主的 Credential/OAuth/Transport 边界管理。
- 动作沿用 snapshot 的 `observationID` 和 `revision`，过期引用返回 `browser_observation_stale`。
- 任意供应商专用工具、未完成标准化 mapping 的 MCP 工具或额外登录流程使用 Passthrough，不扩张 Core Browser Contract。
