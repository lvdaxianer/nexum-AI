# Spec Delta

## MODIFIED Requirements

### Requirement: Provider catalog exposes safe model capabilities

Nexum SHALL expose a provider catalog containing stable provider/model/protocol identifiers, supported capabilities, context limits, and optional pricing estimates without credentials. The protocol identifier SHALL describe the wire contract and SHALL NOT require callers to know a Provider-specific SDK.

#### Scenario: List configured provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains provider, model, and protocol identifiers with capability flags
- **AND** it excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: Catalog is unavailable

- **WHEN** an adapter cannot load its catalog
- **THEN** the caller receives a stable unavailable result or an empty list
- **AND** existing model Prompt requests remain unaffected
