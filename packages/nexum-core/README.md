# Nexum core

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum core is published at `nexum-ai/core`. It provides the core boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/core`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-core.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
