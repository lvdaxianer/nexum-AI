# Tasks

## 1. Server authoritative limits

- [x] 1.1 Add failing tests for default/custom/invalid attachment limit normalization and the read-only limits endpoint; implement `NexumServerOptions` limits, one effective limits object, route, and stable response.
- [x] 1.2 Replace hardcoded Prompt/resource size checks with the effective limits; preserve the 20 MiB inline image ceiling and add boundary/error tests.

## 2. Client and ChatSurface consumption

- [x] 2.1 Add a failing adapter contract/default-adapter test for loading attachment limits; map the endpoint without breaking older adapters. The repository has no `packages/client` or client `generate` script, so generated-client verification is recorded as unavailable.
- [x] 2.2 Make ChatSurface attachment validation consume dynamic limits, preserve defaults and selected files on discovery failure, and add boundary/error tests for file selection, paste, and batch behavior.

## 3. Verification and documentation

- [x] 3.1 Update `apis/nexum.md`, synchronize main OpenSpec specs, run generated-client verification, focused tests, root `bun run check`, and complete code-review/frontend/backend reliability audits.
