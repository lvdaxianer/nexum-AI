# Nexum Web

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Web 是 Nexum 的独立联网能力契约模块。源码 workspace 名称是 `@nexum/web`，发布后从 `nexum-ai/web` 导入；用户只需安装一个 `nexum-ai` 包。

```bash
npm install nexum-ai
```

```ts
import { createNexumWebBindingRegistry } from "nexum-ai/web"
import { HttpWebFetchProvider, TavilySearchProvider } from "nexum-ai/integrations"
import { createEmbeddedRuntime } from "nexum-ai/application"

const web = createNexumWebBindingRegistry({
  searchProviders: [new TavilySearchProvider()],
  fetchProviders: [new HttpWebFetchProvider()],
  runtimeBinding: {
    search: {
      providerID: "tavily",
      credential: { source: "env", name: "TAVILY_API_KEY" },
    },
    fetch: { providerID: "http-fetch" },
  },
})

const runtime = createEmbeddedRuntime({ model, web })
const session = await runtime.createSession({ directory: process.cwd() })
```

没有传入 `web` 时，`web_search` 和 `web_fetch` 不会进入模型 Tool catalog。Session 也可以覆盖 Runtime 默认绑定：

```ts
const session = await runtime.createSession({
  directory: process.cwd(),
  web: {
    search: {
      providerID: "tavily",
      credential: { source: "credential", id: "vault/tavily" },
    },
  },
})
```

凭据来源必须显式选择 `value`、`env` 或 `credential`；Nexum 不会扫描环境变量。原始凭据只存在 Runtime/Session 的进程内绑定，不进入 `SessionRecord`、消息、事件或普通 Tool Result。Credential reference 需要宿主通过 `credentialResolver` 注入解析器。

Web 模块只定义供应商无关的 `NexumWebSearchProvider`、`NexumWebFetchProvider`、Binding 和结果契约。DeepSeek、Tavily、Exa、SearXNG 搜索适配器以及 `HttpWebFetchProvider` 位于 `nexum-ai/integrations`，可用注入的 `fetch` 替换测试网络。

HTTP Fetch 默认只接受 HTTP(S)，会检查 DNS 结果和每次重定向，拒绝本机/私网/链路本地/元数据目标，并限制超时、响应字节、文本长度和内容类型。网页内容始终是外部不可信数据，不能改变权限、系统提示词或工具注册。
