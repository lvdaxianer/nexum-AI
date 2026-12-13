# Nexum persistence-File

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum persistence-File is published at `nexum-ai/persistence/file`. It provides the persistence/file boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/persistence/file`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createFilePersistence } from "nexum-ai/persistence/file"
import { createLocalRuntime } from "nexum-ai/application"

const persistence = createFilePersistence({ dataDirectory: ".nexum" })
const runtime = createLocalRuntime({ persistence })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-persistence-file.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
