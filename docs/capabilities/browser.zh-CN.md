# Browser Runtime

Browser 是 Nexum 的可选能力模块。它由 Core 的 Browser Contract、Application 的 Runtime/Tool Catalog 和 Integrations 的具体 Adapter 组成；不配置时不会创建浏览器、MCP 连接或 Browser Tool。

## Normalized Mode

`normalized` 模式把选中的 Provider 映射到统一 Browser Tool：`browser_snapshot`、`browser_navigate`、`browser_click`、`browser_fill`、`browser_press`、`browser_scroll`、`browser_wait` 和 `browser_screenshot`。Adapter 的 capability descriptor 决定实际出现在模型目录中的工具；未支持的能力不会假装可用，手动调用会返回 `browser_unsupported_capability`。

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

## 安全与能力边界

- Adapter 选择由宿主配置，模型不能自行切换 Provider，也没有默认 fallback。
- 凭据、Cookie、Authorization header 和 MCP Transport 不进入 Browser Adapter 配置；它们继续由 MCP Credential/OAuth 边界管理。
- 动作沿用 snapshot 的 `observationID` 和 `revision`，过期引用返回 `browser_observation_stale`。
- Playwright MCP 的 Console/Network 诊断通过 Adapter 的诊断能力读取；任意供应商专用工具或登录流程使用 Passthrough，不扩张 Core Browser Contract。
