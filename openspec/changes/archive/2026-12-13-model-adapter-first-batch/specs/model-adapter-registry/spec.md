# Spec Delta

## MODIFIED Requirements

### Requirement: Adapter modules SHALL publish safe model presets

Adapter modules SHALL provide discoverable Preset metadata for every built-in Provider, including a stable identifier, Protocol, address, model name, model type, input/output modalities, supported capabilities, and credential requirements. The first official batch SHALL include OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini profiles. Presets MUST NOT contain credential values.

#### Scenario: List the first official adapter batch

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover the first official Provider adapters and their model presets through the existing integration subpaths
- **AND** every preset exposes address, model, protocol, type, modalities, capabilities, and credentialRequired metadata
- **AND** no preset contains an API Key, authorization header value, or secret content

#### Scenario: List an official preset

- **WHEN** Runtime registers an official Adapter and reads its Preset
- **THEN** callers can see address, model, protocol, type, modalities, and capabilities
- **AND** the result does not contain an API Key, authorization header, or secret content

#### Scenario: Preserve explicit protocol reuse

- **WHEN** a first-batch Provider uses a registered compatible wire protocol
- **THEN** Runtime resolves the declared Adapter and Protocol explicitly
- **AND** it reuses the registered protocol implementation without importing a Provider SDK

#### Scenario: Override a preset for one configuration

- **WHEN** a user overrides the model name or address of a built-in Preset
- **THEN** only that user configuration changes
- **AND** the original Preset and other user configurations remain unchanged
