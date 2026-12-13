# Spec Delta

## MODIFIED Requirements

### Requirement: Provider catalog exposes safe model capabilities

Nexum SHALL expose a provider catalog containing stable provider, adapter, preset, model,
and protocol identifiers for exactly 50 built-in models, model type, input/output modalities,
supported capabilities, context limits, and optional pricing estimates without credentials.
The protocol identifier SHALL describe the wire contract and SHALL NOT require callers to
know a Provider-specific SDK.

#### Scenario: List the complete provider catalog

- **WHEN** a caller requests the official provider catalog
- **THEN** the response contains 9 official providers and 50 built-in model entries
- **AND** each model contains provider, adapter, preset, model, protocol, type, modality, and capability metadata
- **AND** the result excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: List the first-batch provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains Qwen, GLM, MiniMax, Mistral, and Gemini entries alongside existing official providers
- **AND** each model contains provider, adapter, preset, model, protocol, type, modality, and capability metadata
- **AND** the result excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: List configured provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains provider, adapter, preset, model, and protocol identifiers with model type, modality, and capability metadata
- **AND** it excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: Catalog remains safe without a credential

- **WHEN** any expanded built-in model has no configured credential
- **THEN** the catalog still exposes its safe identity and capability metadata
- **AND** the catalog does not expose the missing credential value or make an upstream request

#### Scenario: Catalog is unavailable

- **WHEN** an adapter cannot load its catalog
- **THEN** the caller receives a stable unavailable result or an empty list
- **AND** existing model Prompt requests remain unaffected
