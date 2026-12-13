# Nexum persistence-Memory

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum persistence-Memory is published at `nexum-ai/persistence/memory`. It provides the persistence/memory boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/persistence/memory`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createMemoryPersistence } from "nexum-ai/persistence/memory"
import { createEmbeddedRuntime } from "nexum-ai/application"

const persistence = createMemoryPersistence()
const runtime = createEmbeddedRuntime({ persistence })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-persistence-memory.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
