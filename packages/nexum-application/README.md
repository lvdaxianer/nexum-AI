# Nexum application

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum application is published at `nexum-ai/application`. It provides the application boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/application`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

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

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-application.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
