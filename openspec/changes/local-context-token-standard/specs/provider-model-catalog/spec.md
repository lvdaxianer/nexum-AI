# Spec Delta

## MODIFIED Requirements

### Requirement: Provider catalog exposes safe model capabilities

Nexum SHALL expose a provider catalog containing stable provider, adapter, preset, model, and protocol identifiers, model type, input/output modalities, supported capabilities, context limits, and optional pricing estimates without credentials. The protocol identifier SHALL describe the wire contract and SHALL NOT require callers to know a Provider-specific SDK. The catalog MAY expose whether a model has a local tokenizer or protocol estimator, but SHALL NOT expose tokenizer data, credentials, or require a remote counting request to build the catalog. The official catalog SHALL contain 9 providers and exactly 50 built-in model entries, including Qwen, GLM, MiniMax, Mistral, and Gemini alongside the existing official providers.

#### Scenario: List the complete provider catalog

- **WHEN** a caller requests the official provider catalog
- **THEN** the response contains 9 official providers and 50 built-in model entries
- **AND** each model contains provider, adapter, preset, model, protocol, type, modality, and capability metadata
- **AND** the result excludes credential values, authorization headers, tokenizer contents, and remote counting results

#### Scenario: Catalog remains safe without a credential

- **WHEN** a first-batch model has no configured credential
- **THEN** the catalog still exposes its safe identity, capability metadata and local counting mode
- **AND** the catalog does not expose the missing credential value or make an upstream request

#### Scenario: List the first-batch provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains Qwen, GLM, MiniMax, Mistral, and Gemini entries alongside existing official providers
- **AND** each model contains provider, adapter, preset, model, protocol, type, modality, capability metadata and local counting mode
- **AND** the result excludes credential values, authorization headers, tokenizer contents, and remote counting results

#### Scenario: List configured provider catalog

- **WHEN** a caller requests the provider catalog for a configured model
- **THEN** the response contains provider, adapter, preset, model, protocol identifiers with model type, modality, capability metadata and local counting mode
- **AND** it excludes credential values, authorization headers, tokenizer contents, and remote counting results

#### Scenario: Catalog is unavailable

- **WHEN** an adapter cannot load its catalog
- **THEN** the caller receives a stable unavailable result or an empty list
- **AND** existing model Prompt requests remain unaffected
