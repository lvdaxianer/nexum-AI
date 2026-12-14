# provider-model-catalog Specification

## Purpose
为 Nexum 提供 Provider 与模型的统一发现、能力描述和用量语义，使不同模型适配器可以被 CLI、Web、ACP 安全地选择、诊断和展示，而无需了解 Provider-specific SDK。

## Requirements

### Requirement: Provider catalog exposes safe model capabilities

Nexum SHALL expose a provider catalog containing stable provider, adapter, preset, model, and protocol identifiers, model type, input/output modalities, supported capabilities, verified context limits, and optional pricing estimates without credentials. The protocol identifier SHALL describe the wire contract and SHALL NOT require callers to know a Provider-specific SDK. The official catalog SHALL contain 9 providers and exactly 50 built-in model entries, including Qwen, GLM, MiniMax, Mistral, and Gemini alongside the existing official providers. Catalog entries SHALL preserve verified `contextWindow` and optional verified `maxOutputTokens`; missing official values SHALL remain absent and SHALL NOT be inferred from a remote counting endpoint.

#### Scenario: List the complete provider catalog

- **WHEN** a caller requests the official provider catalog
- **THEN** the response contains 9 official providers and 50 built-in model entries
- **AND** each model contains provider, adapter, preset, model, protocol, type, modality, capability, and any verified context-limit metadata
- **AND** the result excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: List the first-batch provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains Qwen, GLM, MiniMax, Mistral, and Gemini entries alongside existing official providers
- **AND** each model contains protocol-neutral identity, capability, and optional context-limit metadata
- **AND** the result excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: List configured provider catalog

- **WHEN** a caller requests the provider catalog
- **THEN** the response contains provider, adapter, preset, model, and protocol identifiers with model type, modality, capability, and optional context-limit metadata
- **AND** it excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: Catalog remains safe without a credential

- **WHEN** a first-batch model has no configured credential
- **THEN** the catalog still exposes its safe identity, capability, and optional context-limit metadata
- **AND** the catalog does not expose the missing credential value or make an upstream request

#### Scenario: Catalog is unavailable

- **WHEN** an adapter cannot load its catalog
- **THEN** the caller receives a stable unavailable result or an empty list
- **AND** existing model Prompt requests remain unaffected

#### Scenario: Catalog preserves custom capacity

- **WHEN** a custom model is registered with complete capacity metadata
- **THEN** the provider catalog returns the same `contextWindow` and `maxOutputTokens`
- **AND** credential values and authorization headers remain excluded

### Requirement: Model responses expose bounded usage

Nexum SHALL represent provider usage and cost as optional bounded fields that can be attached to a model response without changing existing text or tool-call behavior.

#### Scenario: Parse usage from a model response

- **WHEN** a provider returns prompt tokens, completion tokens, total tokens, or an estimated cost
- **THEN** Nexum exposes the numeric usage fields with stable names
- **AND** missing fields remain absent rather than fabricated

#### Scenario: Reject unsafe usage metadata

- **WHEN** provider metadata contains credential-shaped text or an unbounded diagnostic payload
- **THEN** the public usage/diagnostic result omits or bounds that value
- **AND** the model error keeps a stable classification

### Requirement: Provider errors remain portable

Nexum SHALL map Provider-specific failures to stable model error categories while preserving bounded retry-after and reasoning/finish semantics.

#### Scenario: Rate limit includes retry guidance

- **WHEN** a Provider returns a rate-limit response with retry guidance
- **THEN** Nexum exposes a bounded retryAfterMs value
- **AND** no credential or raw response body is returned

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
