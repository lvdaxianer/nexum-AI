# Nexum persistence-Postgres

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum persistence-Postgres is published at `nexum-ai/persistence/postgres`. It provides the persistence/postgres boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/persistence/postgres`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```bash
NEXUM_POSTGRES_URL='postgresql://nexum_runtime:<password>@postgres.example.com:5432/nexum'
```

```ts
import { createPostgresPersistence } from "nexum-ai/persistence/postgres"

const persistence = await createPostgresPersistence({
  databaseUrl: process.env.NEXUM_POSTGRES_URL,
})
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-persistence-postgres.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
