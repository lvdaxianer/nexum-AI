# Spec Delta

## MODIFIED Requirements

### Requirement: Adapter modules SHALL publish safe model presets

Adapter modules SHALL provide discoverable Preset metadata for every built-in Provider,
including a stable identifier, Protocol, address, model name, model type, input/output
modalities, supported capabilities, and credential requirements. The official catalog
SHALL contain exactly 50 built-in presets distributed across the existing nine official
Provider profiles. Presets MUST NOT contain credential values.

#### Scenario: List the complete official model catalog

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover 9 official Provider adapters and exactly 50 built-in model presets
- **AND** every preset exposes address, model, protocol, type, modalities, capabilities, and credentialRequired metadata
- **AND** no preset contains an API Key, authorization header value, or secret content

#### Scenario: List the first official adapter batch

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover the first official Provider adapters and their model presets through the existing integration subpaths
- **AND** every preset exposes address, model, protocol, type, modalities, capabilities, and credentialRequired metadata
- **AND** no preset contains an API Key, authorization header value, or secret content

#### Scenario: List an official preset

- **WHEN** Runtime registers an official Adapter and reads its Preset
- **THEN** callers can see address, model, protocol, type, modalities, and capabilities
- **AND** the result does not contain an API Key, authorization header, or secret content

#### Scenario: Override a preset for one configuration

- **WHEN** a user overrides the model name or address of a built-in Preset
- **THEN** only that user configuration changes
- **AND** the original Preset and other user configurations remain unchanged

#### Scenario: Preserve explicit protocol reuse for the expanded catalog

- **WHEN** an added model uses a protocol already registered by its Provider profile
- **THEN** Runtime resolves the declared Adapter and Protocol explicitly
- **AND** it reuses the registered protocol implementation without importing a Provider SDK

#### Scenario: Preserve custom adapter registration

- **WHEN** a caller registers a custom Adapter beside the expanded official catalog
- **THEN** the caller can resolve and execute the custom Adapter through the same Core contract
- **AND** the built-in preset count and official profile metadata remain unchanged
