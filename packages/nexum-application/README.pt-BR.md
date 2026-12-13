# Nexum application — composição do Runtime
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve composição do Runtime do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve composição do Runtime do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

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
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-application.md](../../docs/modules/nexum-application.md)
- [session-tool-runtime.md](../../docs/zh-CN/examples/session-tool-runtime.md)
- [plugin-integration.md](../../docs/zh-CN/capabilities/plugin-integration.md)
- [plugins.md](../../docs/capabilities/plugins.md)
## License
MIT