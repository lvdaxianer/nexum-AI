# `nexum-ai/persistence/sqlite`

[English](nexum-persistence-sqlite.md) · [简体中文](nexum-persistence-sqlite.zh-CN.md) · [日本語](nexum-persistence-sqlite.ja-JP.md) · [한국어](nexum-persistence-sqlite.ko-KR.md) · [Español](nexum-persistence-sqlite.es.md) · [Português (Brasil)](nexum-persistence-sqlite.pt-BR.md) · [繁體中文](nexum-persistence-sqlite.zh-TW.md)

SQLite Persistence stores runtime state transactionally and is the recommended
choice for a Server or any application that must recover after restart.

## Public API

```ts
import { createSqlitePersistence } from "nexum-ai/persistence/sqlite"

const persistence = await createSqlitePersistence({
  databasePath: ".nexum-ai/nexum.db",
})
```

| Option | Type | Required | Meaning |
| --- | --- | --- | --- |
| `databasePath` | `string` | no | SQLite file; defaults to `.nexum-ai/nexum.db` |

The database contains Session, message, event, interaction, and runtime state.
Use `createSqliteRuntime` for the normal Application-level composition; use this
module directly when replacing one Persistence boundary.
