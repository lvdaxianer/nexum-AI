# Nexum web — contratos de capacidades de red
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe contratos de capacidades de red de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe contratos de capacidades de red de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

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
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-web.md](../../docs/modules/nexum-web.md)
## License
MIT