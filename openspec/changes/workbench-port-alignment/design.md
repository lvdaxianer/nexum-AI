# Design

## Context

See `proposal.md` for the motivation. The Test Workbench currently hardcodes the backend port in `src/dev.ts`, while the Vite child process inherits `VITE_NEXUM_API_URL` from the parent environment. A stale or manually supplied URL can therefore point the UI at a different Runtime. The same `src/dev.ts` already owns Plugin Registry creation and Runtime composition, so the fix belongs at this process boundary.

## Goals / Non-Goals

**Goals:**

- Keep one authoritative local API port for the Workbench backend and UI.
- Preserve the existing Plugin Registry and automatic Loop Plugin wiring.
- Make the port resolution independently testable.
- Keep the default local endpoint compatible with the existing Workbench.

**Non-Goals:**

- No changes to Plugin Runtime, Protocol, Server routes, or published package exports.
- No changes to the MCP connection model.
- No support for managing a separately hosted remote API from this Workbench startup path.

## Decisions

1. **Use `NEXUM_TEST_API_PORT` as the Workbench port setting.** The setting is scoped to the Test Workbench and defaults to `4097`, avoiding reuse of a generic API variable whose semantics differ across standalone Server and UI launches.
2. **Inject the derived local URL into the Vite child process.** The parent process will construct `http://127.0.0.1:<port>` from the resolved port and pass it as `VITE_NEXUM_API_URL`, preventing inherited stale values from reconnecting the UI to another process.
3. **Keep Plugin wiring in the existing Workbench composition.** The change will not duplicate or relocate Plugin registration; it will only make the existing `src/dev.ts` process the one serving the configured endpoint.
4. **Test the boundary with pure configuration tests.** A small resolver will be tested with default, valid custom, and invalid values; the existing Workbench Plugin registry test and a runtime/API smoke check will provide integration evidence.

Alternatives considered:

- Derive the backend port from `VITE_NEXUM_API_URL`: rejected because a UI override can point to a remote or stale process and would make the backend follow an incidental client setting.
- Change only the hardcoded Server port: rejected because the UI child can still inherit a different `VITE_NEXUM_API_URL`.
- Remove port configurability and force `4097`: rejected because parallel local Workbench instances need separate endpoints.

## Risks / Trade-offs

- [Risk] An already-running process may still occupy the selected port. → Preserve the existing startup failure and require the operator to choose a free port or stop the old process.
- [Risk] Existing users intentionally using a remote `VITE_NEXUM_API_URL` with this launcher will be redirected to the local Workbench backend. → This launcher is the coupled Test Workbench entrypoint; remote API composition remains available through standalone UI/client configuration outside this startup path.
- [Risk] Adding an environment variable without documenting it creates an invisible launch contract. → Update `.env.example` and the Workbench module documentation if required by the project hygiene check.

## Migration Plan

1. Start the Workbench with no new setting and verify the default endpoint remains `4097`.
2. For a parallel instance, set `NEXUM_TEST_API_PORT` to a free port and start the Workbench; the child UI receives the matching URL automatically.
3. Roll back by removing the new setting and reverting the change; the default behavior remains the existing `4097` endpoint.
