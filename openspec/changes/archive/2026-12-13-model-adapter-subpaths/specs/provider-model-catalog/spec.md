# Spec Delta

## MODIFIED Requirements

### Requirement: Provider catalog exposes safe model capabilities

Nexum SHALL expose a provider catalog containing stable provider, adapter, preset, model, and protocol identifiers, model type, input/output modalities, supported capabilities, context limits, and optional pricing estimates without credentials. The protocol identifier SHALL describe the wire contract and SHALL NOT require callers to know a Provider-specific SDK.

#### Scenario: List configured provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains provider, adapter, preset, model, and protocol identifiers with model type, modality, and capability metadata
- **AND** it excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: Catalog is unavailable

- **WHEN** an adapter cannot load its catalog
- **THEN** the caller receives a stable unavailable result or an empty list
- **AND** existing model Prompt requests remain unaffected

## ADDED Requirements

### Requirement: Catalog SHALL distinguish built-in and user-defined presets

Provider catalog entries SHALL identify whether a Preset is built-in or user-defined, while preserving stable user-selected overrides independently from the built-in definition.

#### Scenario: User overrides a built-in preset

- **WHEN** a user changes the model or address of a built-in Preset
- **THEN** the catalog identifies the selected configuration as user-defined or overridden
- **AND** the original built-in Preset remains available and unchanged

#### Scenario: Built-in preset is updated

- **WHEN** a later Adapter module publishes a new version of a built-in Preset
- **THEN** existing user configurations keep their selected model and address
- **AND** the runtime does not silently replace an active configuration
