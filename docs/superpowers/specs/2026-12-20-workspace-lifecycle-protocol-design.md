# Workspace Lifecycle Protocol Design

## Context

Nexum needs one lifecycle contract for agent work that can run in a Git repository or
in a non-Git directory. The execution backend changes the provisioning and integration
mechanics, but it must not change the observable lifecycle or correlation model.

## Design

The Core domain models `WorkItem`, `Mission`, `ExecutionAttempt`, `Workspace`, and
`ProviderRef`. A workspace has an explicit state machine from request and provisioning
through task completion, review, integration, and cleanup. Invalid transitions fail with
a stable domain error; a cleaned workspace cannot be reactivated.

The Protocol exposes the same lifecycle as typed events. Every workspace event carries
the work item, mission, attempt, and workspace IDs, plus the optional session/child
session correlation. Git and filesystem implementations will later publish the same
event vocabulary and differ only in backend-specific actions and metadata.

This stage intentionally stops at the shared contract. Persistence, providers,
Subagent Coordinator integration, Server control APIs, and Todo end-to-end execution
are separate tasks so that the protocol remains independently testable.

## Acceptance

- Core tests cover the happy path, invalid transitions, and provider-neutral identity.
- Protocol tests cover the complete workspace event vocabulary and correlation fields.
- Existing protocol contract tests are updated to assert the expanded stable vocabulary.
