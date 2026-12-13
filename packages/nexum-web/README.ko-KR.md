# Nexum web — 네트워크 능력 계약
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
이 README는 Nexum의 네트워크 능력 계약을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.
## 설치

```bash
npm install nexum-ai
```
## 기능 설명

이 README는 Nexum의 네트워크 능력 계약을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

코드 예제와 프로토콜/API 이름은 그대로 유지하여 바로 복사해 사용할 수 있습니다.
## 예제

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
## 전체 레퍼런스

전체 섹션, 매개변수 및 경계 설명은 [README.md](README.md).


관련 링크

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-web.md](../../docs/modules/nexum-web.md)
## License
MIT