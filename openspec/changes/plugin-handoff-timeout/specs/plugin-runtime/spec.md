# Plugin Runtime

## MODIFIED Requirements

### Requirement: Plugin model calls have a host-enforced completion boundary

The Plugin model runtime MUST stop waiting for a model stream when either the configured idle timeout or total duration expires, even when the Provider ignores `AbortSignal`.

#### Scenario: Provider ignores cancellation

- **WHEN** a Plugin model stream does not yield another item and does not respond to abort
- **THEN** the host rejects the call with the stable total-duration or idle-timeout error within the configured boundary
- **AND** the main Coding Loop can continue its fail-open recovery path
