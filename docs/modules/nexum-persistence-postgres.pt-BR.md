# `nexum-ai/persistence/postgres`

[English](nexum-persistence-postgres.md) · [简体中文](nexum-persistence-postgres.zh-CN.md) · [日本語](nexum-persistence-postgres.ja-JP.md) · [한국어](nexum-persistence-postgres.ko-KR.md) · [Español](nexum-persistence-postgres.es.md) · [Português (Brasil)](nexum-persistence-postgres.pt-BR.md) · [繁體中文](nexum-persistence-postgres.zh-TW.md)

PostgreSQL Persistence is the production-oriented persistence adapter for a
Server process that handles many concurrent Sessions. Setting
`NEXUM_POSTGRES_URL` (or explicitly `NEXUM_PERSISTENCE=postgres`) makes the
Application Runtime compose the full set of PostgreSQL stores.

## Connection configuration

The canonical production configuration is a PostgreSQL DSN injected through the
deployment environment, not committed to the repository:

```bash
NEXUM_POSTGRES_URL='postgresql://nexum_runtime:<password>@postgres.example.com:5432/nexum'
```

The adapter receives that value through `createPostgresPersistence`:

```ts
import { createPostgresPersistence } from "nexum-ai/persistence/postgres"

const persistence = await createPostgresPersistence({
  databaseUrl: process.env.NEXUM_POSTGRES_URL,
})
```

The adapter owns one bounded pool per Runtime. It does not create a connection
per Session and it does not silently fall back to SQLite, File, or Memory when
PostgreSQL is unavailable. Connection acquisition, query, transaction, and
shutdown waits are bounded, and credentials must never appear in logs.

Integration tests use a separate database through `NEXUM_TEST_POSTGRES_URL`.
They must not point at production or share mutable development data.

## Schema lifecycle

Users create the PostgreSQL database, schema, and role. Nexum creates and
upgrades its own tables at Runtime startup through an idempotent migration
runner. The application checks connectivity, obtains the migration lock,
validates migration versions and checksums, applies missing migrations, and
only then serves Persistence requests.

Users do not need to copy a Nexum `CREATE TABLE` script. A database schema
newer than the adapter supports fails closed. A deployment that uses a
runtime-only role without DDL permission must run the same migrations before
starting the application; startup still validates the resulting schema.

## Tables

| Table | Responsibility |
| --- | --- |
| `nexum_schema_migrations` | Applied migration versions and checksums |
| `nexum_session` | Session metadata and lifecycle state |
| `nexum_message_history` | Versioned canonical message snapshot per Session |
| `nexum_interaction` | Permission and Question interaction records |
| `nexum_execution` | Execution status, recovery marker, and attempt accounting |
| `nexum_event_sequence` | Per-Session event sequence allocation |
| `nexum_event` | Durable event history and cursor replay |
| `nexum_session_tool_binding` | Session Tool metadata and revisions |
| `nexum_session_skill_binding` | Session Skill binding metadata: Session, Skill, digest, status, and update time |
| `nexum_record` | Bounded JSONB records for low-frequency configuration and memory |

`nexum_record` covers model configuration, role prompt, permission policy,
memory, Skill registration, locale, and MCP server configuration. Model secrets
use `credentialRef` or an external credential port. MCP OAuth credentials are a
separate security boundary and are not returned by normal configuration reads,
events, HTTP responses, or logs.

The Session Skill table is an adapter-owned representation of the Core
`NexumSessionSkillBindingStore` Port. It stores no Skill source text, executable
functions, connection objects, or credentials.

## Delete, backup, and migration boundaries

Deleting a Session removes its related hot-path rows, including
`nexum_session_skill_binding`, and records in one database transaction.
PostgreSQL backups or PITR should include all `nexum_*` tables and
`nexum_schema_migrations`. The adapter does not migrate an existing SQLite file
automatically, and migrations must not be edited or manually downgraded.

See the source package guide at
[`packages/nexum-persistence-postgres/README.md`](../../packages/nexum-persistence-postgres/README.md)
for the operational checklist and the OpenSpec design for the implementation
contract.
