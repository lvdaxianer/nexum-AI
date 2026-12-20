# Spec Delta

## ADDED Requirements

### Requirement: Model stream cancellation SHALL settle independently of upstream cleanup

Runtime SHALL complete the caller-visible cancellation or timeout result within a bounded local path even when an upstream model iterator does not promptly resolve its cleanup operation.

#### Scenario: Cancel a reasoning stream whose provider cleanup hangs

- **WHEN** the caller aborts a model stream while the provider is still reasoning and the provider does not resolve iterator cleanup promptly
- **THEN** Runtime SHALL publish one cancellation or timeout terminal result without waiting indefinitely for provider cleanup
- **AND** SHALL still invoke upstream cleanup on a best-effort basis

#### Scenario: Repeated cancellation is idempotent

- **WHEN** cancellation is requested more than once for the same model step
- **THEN** Runtime SHALL expose one terminal cancellation result and SHALL NOT duplicate terminal events or leave the run active
