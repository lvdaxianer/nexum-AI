# Nexum persistence-Postgres — persistencia PostgreSQL
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe persistencia PostgreSQL de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe persistencia PostgreSQL de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```bash
NEXUM_POSTGRES_URL='postgresql://nexum_runtime:<password>@postgres.example.com:5432/nexum'
```

```ts
import { createPostgresPersistence } from "nexum-ai/persistence/postgres"

const persistence = await createPostgresPersistence({
  databaseUrl: process.env.NEXUM_POSTGRES_URL,
})
```
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-persistence-postgres.md](../../docs/modules/nexum-persistence-postgres.md)
## License
MIT