# Nexum surface-Adapter — frontera entre UI y protocolo
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe frontera entre UI y protocolo de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe frontera entre UI y protocolo de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```ts
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const adapter = createChatProtocolAdapter({ baseUrl: "http://127.0.0.1:4097" })
const history = await adapter.loadHistory({ sessionID })
```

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
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-surface-adapter.md](../../docs/modules/nexum-surface-adapter.md)
## License
MIT