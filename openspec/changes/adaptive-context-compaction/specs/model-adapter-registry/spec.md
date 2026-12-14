# Spec Delta

## MODIFIED Requirements

### Requirement: Adapter modules SHALL publish safe model presets

Adapter modules SHALL provide discoverable Preset metadata containing at least stable identity, Protocol, address, model name, model type, input/output modalities, capabilities, credential requirement, and optional context window and maximum output token limits; Presets SHALL NOT contain credential values. Official Adapters SHALL contain OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini profiles, with the official catalog fixed at 50 built-in presets.

#### Scenario: List the complete official model catalog

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover 9 official Provider Adapters and exactly 50 built-in model Presets
- **AND** every Preset exposes address, model, protocol, type, modalities, capabilities, credentialRequired, and any verified context limits
- **AND** no Preset exposes API Keys, Authorization header values, or secret content

#### Scenario: List the first official adapter batch

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover the first-batch official Provider Adapters through the existing Integration subpath
- **AND** each Preset exposes protocol-neutral model metadata and optional context limits
- **AND** no Preset exposes API Keys, Authorization header values, or secret content

#### Scenario: List an official preset

- **WHEN** Runtime registers an official Adapter and reads one Preset
- **THEN** callers can see its address, model, protocol, type, modalities, capabilities, credential requirement, and optional context limits
- **AND** the result contains no API Key, authorization header, or secret content

#### Scenario: Override a preset for one configuration

- **WHEN** a user overrides a Preset's model name or address
- **THEN** only that user configuration changes
- **AND** the original Preset, its context metadata, and other user configurations remain unchanged
