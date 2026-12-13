# Nexum persistence-Sqlite

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum persistence-Sqlite is published at `nexum-ai/persistence/sqlite`. It provides the persistence/sqlite boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/persistence/sqlite`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createSqlitePersistence } from "nexum-ai/persistence/sqlite"
import { createSqliteRuntime } from "nexum-ai/application"

const persistence = await createSqlitePersistence({ databasePath: ".nexum-ai/nexum.db" })
const runtime = await createSqliteRuntime({ persistence })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-persistence-sqlite.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
