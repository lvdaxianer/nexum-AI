# Attachment Resource T2 Audit

## Scope

Tasks 2.1–2.5 from `openspec/changes/attachment-resource-context`:
deterministic parsing, safe archive extraction, bounded indexing/search/read,
controlled Core/Application tools, and public API documentation.

## Evidence

- `bun test` + `bun typecheck` in `packages/nexum-protocol`: 41 passed, 0 failed.
- `bun test` + `bun typecheck` in `packages/nexum-core`: 490 passed, 0 failed.
- `bun test` in `packages/nexum-application`: attachment resource tool test passed; one existing `LocalForkAdapter` test still fails because the observed event list includes `subagent.review.ready` in addition to its expected events. The same failure reproduced before and after a rerun; no related application logic was changed.
- `bun typecheck` in `packages/nexum-application`: passed.
- `bun test` + `bun typecheck` in `packages/nexum-server`: 177 passed, 0 failed.
- `openspec validate attachment-resource-context --strict`: passed.
- Root `bun run check`: 17/17 package typechecks passed; lint passed.
- `git diff --check`: passed.

## Review findings and disposition

- Resource bytes remain in the Runtime-managed attachment root, separate from
  the Session project directory; HTTP requests and controlled tools carry the
  Session ID to enforce ownership.
- Upload completion enters `parsing`; parsing runs asynchronously and records a
  `ready` index or a stable `failed` manifest without putting source bytes in
  canonical history.
- ZIP, TAR, TGZ, and TAR.GZ paths are checked before indexing; unsafe paths,
  links, encryption, unsupported compression, entry count, per-entry size, and
  expanded-size limits fail the whole parse.
- Search and read have explicit result limits, line ranges, and character
  bounds. The Application tools clamp their per-call limits again before
  invoking the resource port.
- The existing Application baseline event test remains documented as a
  pre-existing failure and is not masked or modified by this change.
