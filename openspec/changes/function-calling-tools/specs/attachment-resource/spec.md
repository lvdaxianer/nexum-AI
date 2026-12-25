# Spec Delta

## ADDED Requirements

### Requirement: Default attachment resources SHALL be limited to 100 MiB

Runtime SHALL use 100 MiB as the default maximum size for one attachment resource, while allowing a deployment to provide a stricter explicit limit.

#### Scenario: Create a resource within the default limit
- **WHEN** a client creates a resource of exactly 100 MiB or less
- **THEN** Runtime accepts the metadata and allows the resumable upload lifecycle to continue

#### Scenario: Create a resource above the default limit
- **WHEN** a client creates a resource above 100 MiB without a larger deployment limit
- **THEN** Runtime returns a stable too-large error before creating source storage

### Requirement: CSV resource analysis SHALL remain on demand

Runtime SHALL expose CSV metadata, query results and aggregates only through bounded Tool requests and SHALL NOT place the complete CSV resource into a Prompt or Tool result.

#### Scenario: Query a ready CSV resource
- **WHEN** a Tool requests a bounded CSV operation for a ready resource
- **THEN** Runtime returns only the requested rows, columns or aggregate values with source metadata

#### Scenario: Attempt full CSV retrieval
- **WHEN** a caller requests an unbounded full-file CSV result
- **THEN** Runtime rejects or bounds the request and does not return the complete resource
