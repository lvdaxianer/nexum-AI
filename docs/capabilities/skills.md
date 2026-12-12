# Skill capability

[中文](../zh-CN/capabilities/skills.md)

Skills are locally discoverable instruction and tool bundles. Nexum validates a
Skill before exposing it and returns a safe summary suitable for a UI or
management command. The standalone service scans the current working
directory's `skills/` root at startup by default.

## Skill summary

| Field | Meaning |
| --- | --- |
| `id`, `name`, `description`, `version` | Skill metadata |
| `digest` | Stable SHA-256 digest of relative files and content |
| `fileCount`, `files` | File count and relative file list |
| `status` | `ready`, `invalid`, or `conflict` |
| `diagnostics` | Safe validation messages without secrets or raw command output |
| `sourceType` | Currently `local-directory` |
| `sourceKind` | `builtin` for a configured root child, `registered` for a registered source |

## Registry lifecycle

The registry discovers configured roots at startup, validates candidate files,
persists the discovered source metadata, and restores those sources on later
starts. Invalid or conflicting Skills remain visible with diagnostics and are
not invoked. With a configured absolute `skillRoot`, built-ins are discovered
under `global/builtin`, registered Global sources are copied under
`global/registered`, and private Session sources are kept under
`sessions/<sessionID>/skills`. The original source is only used during
registration or update.

## Use from a client

Use the Skill list/detail/validate/register/update/refresh/unregister/remove
routes exposed by Server or the matching Client methods. A Surface can use the
list for `@skill` autocomplete, display diagnostics, and refresh after `skill.updated` without
waiting for the Server to load plugins first.

The same Global and Session lifecycle is available through the `skill_registry`
Runtime Tool. Use `name` as the stable identity. `path` must be an absolute,
Server-visible local Skill directory containing `SKILL.md`; relative paths,
URLs, and direct `SKILL.md` file paths are rejected. Use `scope: "session"`
for operations bound to the current Session. Mutation operations must explicitly provide
`scope: "global"` or `scope: "session"`; omitting scope is rejected instead of silently
writing a Session request into the Global registry.

See [Application](../modules/nexum-application.md), [Client](../modules/nexum-client.md),
and [Events](events.md).

## Registration lifecycle

Application combines a local Skill source with the Persistence registry:

```text
configured roots / registered name + path
  → scan and validate SKILL.md
  → aggregate candidates and detect duplicates
  → persist name, path, digest, status, and diagnostics
  → expose a safe summary to Server and Client
```

Registering the same name and content digest is idempotent. A configured root child
is a `builtin` Skill; a source registered outside those roots is a
`registered` Skill. Unregistering removes only a `registered` Global registry
entry and never deletes its source directory. A `builtin` Skill must be removed
with the dedicated operation, which only deletes a real direct-child directory
of a configured root. A duplicate ID is reported as `conflict`; an invalid or
conflicting Skill cannot be activated. Updating a registered Global Skill
validates the replacement and requires the same ID.

The default standalone service root is `./skills`, with one Skill per direct
child directory. A host product can pass other roots through `skillRoots` when
it creates the Runtime. A directory added after startup is not watched or
discovered automatically; the owning product should call the name/path-based
register operation:

```http
POST /api/nexum/skills/register
Content-Type: application/json

{ "name": "code-review", "path": "/path/to/skill" }
```

Registration records the stable name, source path, and safe metadata. The source path and the
managed `skillRoot` must both be absolute directory paths visible to the Server. Global and
Session registration copy the source into their respective controlled directories; the original
source is never modified by registration. Removing a registered Global removes its controlled
copy, while removing a built-in explicitly deletes its configured-root child directory.

## Global Skills and Session Skills

The global Skill registry is Runtime-scoped: it discovers, validates, and
manages available Skill sources. A registered Global source is physically
copied into `<skillRoot>/global/registered/<skillID>`. A private Session Skill
is also managed by the same Registry contract, but its source is physically copied into
`<skillRoot>/sessions/<sessionID>/skills/<skillID>` and its metadata is scoped
to that Session. The original source path is not used for activation.

Use the Session control routes to inspect or change that selection:

```http
GET /api/nexum/session/{sessionID}/skills
POST /api/nexum/session/{sessionID}/skills
GET /api/nexum/session/{sessionID}/skills/{skillID}
POST /api/nexum/session/{sessionID}/skills/refresh
PUT /api/nexum/session/{sessionID}/skills/{skillID}
PATCH /api/nexum/session/{sessionID}/skills/{skillID}
DELETE /api/nexum/session/{sessionID}/skills/{skillID}
```

The `POST` body accepts `{ "name": "..." }` to copy a Global source or
`{ "name": "...", "path": "/path/to/skill" }` to copy and validate a local
source; create-session accepts the same array as `sessionSkills`. Both forms
write private metadata and run
`skill.use` for the target Session. `PATCH` atomically replaces a private copy;
`DELETE` removes its binding and private source. `PUT` remains the compatibility
operation for enabling a Global Skill without creating a private copy.

An enabled binding is restored for subsequent model requests. A missing,
invalid, or conflicting source is reported as `unavailable` and is skipped
safely. Explicit `@skill` references remain prompt-scoped and keep their
mention metadata; when both sources name the same Skill, the private Session
Skill wins without duplicating the activation.

## Explicit activation

When a user writes `@<skill-id>` in a Prompt, the Runtime preserves mention
positions, keeps the first occurrence of duplicate IDs, looks up the safe
registry summary, and checks that the status is `ready`. Each Skill then passes
through a `skill.use` Permission request. After approval, `SKILL.md` becomes a
temporary system message for the current model run and the Runtime emits
`skill.activated` or `skill.failed`.

Skill source text is not copied into ordinary canonical history. Shell, file,
and external calls made by a Skill still use the normal Tool and Permission
boundaries; a Skill cannot bypass the host sandbox.

## Session Tool declarations and Providers

A Skill can declare Tools from multiple Providers in its `SKILL.md`
frontmatter:

```yaml
tools:
  - provider: dix
    names: [dx_create_dip, dx_validate_dip]
```

The declaration says what is needed; the host registers the implementation via
`skillToolProviders`. A Provider may wrap local functions, MCP, or HTTP, and is
loaded only when the Session catalog is resolved. Its `execute` function still
uses the existing Permission, cancellation, timeout, and event boundaries.

Session Skill bindings and Session Tool bindings persist only safe metadata.
Functions, Skill source text, connection objects, and credentials are never
persisted. Before every model request, Runtime reconciles the current Session
bindings against the global Registry, then merges valid Session Tools with
global Tools; Session Tools win name conflicts. If a Skill changes from `A/B/C`
to `A/D`, the next request immediately sees `A/D` without rewriting message
history.

See the complete [Skill Session Tool example](../examples/session-tool-runtime.md)
for local, MCP, and HTTP Provider shapes.

## UI behavior

A Surface can use the list for `@` autocomplete, show validation diagnostics,
and refresh after `skill.updated`. It should show `invalid` and `conflict`
items as actionable diagnostics rather than as ready-to-run Skills, label
`builtin` entries with source deletion and `registered` entries with
unregistration, and keep the row actionable when a destructive request fails.
