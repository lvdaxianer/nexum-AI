# `nexum-ai/web`

[English](../../modules/nexum-web.md) · [简体中文](../../modules/nexum-web.zh-CN.md) · [日本語](../../modules/nexum-web.ja-JP.md) · [한국어](../../modules/nexum-web.ko-KR.md) · [Español](../../modules/nexum-web.es.md) · [Português (Brasil)](../../modules/nexum-web.pt-BR.md) · [繁體中文](../../modules/nexum-web.zh-TW.md)

源码模块：`@nexum/web`。用户安装唯一公共包 `nexum-ai` 后，从 `nexum-ai/web` 导入 Web 契约和绑定注册表。

## 职责

Web 模块只定义可替换的搜索、网页读取、Provider、Binding、凭据来源、规范化结果和稳定错误。它不绑定 DeepSeek、Tavily、Exa 或 SearXNG；具体适配器位于 `nexum-ai/integrations`。

默认不开启 Web。只有 Application Runtime 显式传入 Web registry，或创建/绑定 Session 时提供 Web binding，模型才会看到 `web_search` 和 `web_fetch`。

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

Session 可以覆盖 Runtime 默认绑定：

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

凭据来源必须显式使用 `value`、`env` 或 `credential`。Nexum 不会因为环境变量存在就自动启用搜索，也不会自动在 Provider 之间 fallback。原始凭据不进入 `SessionRecord`、消息、Prompt、事件或 Tool Result；`credential` 需要宿主通过 `credentialResolver` 解析。

## 安全边界

`HttpWebFetchProvider` 只接受 HTTP(S)，会在初始目标和每次重定向处重新检查 DNS、私网、链路本地和云元数据目标，并限制超时、响应字节、文本长度、内容类型和取消信号。网页内容被视为外部不可信数据，不能改变系统提示词、权限策略或工具注册。

## 依赖边界

`@nexum/web` 只依赖 Core 类型；Integrations 实现 Provider，Application 负责把 Web Tool 接入现有 Session Tool catalog、Permission、取消、超时和 ToolPort 生命周期。
