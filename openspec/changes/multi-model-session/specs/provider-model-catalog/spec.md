# Spec Delta

## MODIFIED Requirements

### Requirement: Provider catalog exposes safe model capabilities

Nexum SHALL expose a provider catalog containing stable provider, adapter, preset, model, and protocol identifiers, model type, input/output modalities, supported capabilities, verified context limits, optional pricing estimates, and role-specific membership in the `llm` and `multimodal` pools without credentials. The protocol identifier SHALL describe the wire contract and SHALL NOT require callers to know a Provider-specific SDK. The official catalog SHALL contain 9 providers and exactly 50 built-in model entries, including Qwen, GLM, MiniMax, Mistral, and Gemini alongside the existing official providers. Catalog entries SHALL preserve verified `contextWindow` and optional verified `maxOutputTokens`; missing official values SHALL remain absent and SHALL NOT be inferred from a remote counting endpoint.

#### Scenario: List the complete provider catalog
- **WHEN** a caller requests the official provider catalog
- **THEN** the response contains 9 official providers and 50 built-in model entries
- **AND** each model contains provider, adapter, preset, model, protocol, type, modality, capability, role membership, and any verified context-limit metadata
- **AND** the result excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: List the first-batch provider catalog
- **WHEN** a caller requests the provider catalog
- **THEN** the response contains Qwen, GLM, MiniMax, Mistral, and Gemini entries alongside existing official providers
- **AND** each model contains protocol-neutral identity, capability, role membership, and optional context-limit metadata
- **AND** the result excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: List configured provider catalog
- **WHEN** a caller requests the provider catalog
- **THEN** the response contains provider, adapter, preset, model, protocol, model type, modality, capability, and role membership for each configured model
- **AND** it exposes separate selectable `llm` and `multimodal` collections
- **AND** it excludes credential values, authorization headers, and raw upstream configuration

#### Scenario: Catalog remains safe without a credential
- **WHEN** a first-batch model has no configured credential
- **THEN** the catalog still exposes its safe identity, capability, role membership, and optional context-limit metadata
- **AND** the catalog does not expose the missing credential value or make an upstream request

#### Scenario: Catalog is unavailable
- **WHEN** an adapter cannot load its catalog
- **THEN** the caller receives a stable unavailable result or an empty list
- **AND** existing model Prompt requests remain unaffected

#### Scenario: Catalog preserves custom capacity
- **WHEN** a custom model is registered with complete capacity metadata
- **THEN** the provider catalog returns the same `contextWindow` and `maxOutputTokens`
- **AND** credential values and authorization headers remain excluded

#### Scenario: A model belongs to both roles
- **WHEN** a configured model supports text generation and image input
- **THEN** the catalog may expose the same stable model identity in both the `llm` and `multimodal` collections
- **AND** callers can select the model independently for each Session role
