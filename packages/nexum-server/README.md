# Nexum server

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum server is published at `nexum-ai/server`. It provides the server boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/server`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createSqliteRuntime } from "nexum-ai/application"
import { startNexumServer } from "nexum-ai/server"

const runtime = await createSqliteRuntime({ databasePath: ".nexum-ai/nexum.db" })
const server = await startNexumServer({ runtime, port: 4097 })
console.log(server.url)
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-server.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
