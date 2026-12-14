# Spec Delta

## MODIFIED Requirements

### Requirement: Public model metadata SHALL be safe and protocol-neutral

Model snapshots, Catalogs, and error results SHALL expose only stable model, protocol, capability, usage, and bounded context-limit metadata; they SHALL NOT expose credentials, authorization headers, or raw response bodies. Context limits SHALL be optional so legacy adapters remain compatible, and the metadata SHALL be sufficient for Core to select a local compaction threshold without a Provider SDK or remote token-counting request.

#### Scenario: Publish a configured model

- **WHEN** a caller reads a model snapshot or Provider catalog
- **THEN** the result contains model and protocol identifiers, capability information, and any verified context window or maximum output limit
- **AND** the result does not contain credential, authorization header, or unfiltered Provider configuration

#### Scenario: Preserve a legacy model snapshot

- **WHEN** a Session uses a snapshot created before context limits were supported
- **THEN** the snapshot remains valid with absent context-limit fields
- **AND** Core uses its local 3,000-token fallback policy

#### Scenario: Sanitize an upstream failure

- **WHEN** an upstream error body contains credential-shaped text or over-sized diagnostic content
- **THEN** the public error keeps only a stable category and bounded safe information
- **AND** raw response content and token-counting endpoint details do not enter persisted events or API responses
