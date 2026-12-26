# Spec Delta

## MODIFIED Requirements

### Requirement: Attachment resources SHALL default to a 100 MiB per-file limit

Runtime SHALL use the effective `attachmentMaxFileBytes` value for resource files instead of a hardcoded per-file limit, while retaining the default of 100 MiB. Batch admission SHALL use the effective `attachmentMaxBatchBytes` value instead of a hardcoded 256 MiB total limit.

#### Scenario: Resource file uses the configured single-file limit

- **WHEN** a resource file is at or above the configured boundary
- **THEN** resource validation accepts exactly the boundary and rejects the first byte above it with a stable size error

#### Scenario: Reject a resource over the effective limit

- **WHEN** a caller creates a resource larger than the configured `maxFileBytes` limit
- **THEN** Runtime rejects it before allocating attachment storage

#### Scenario: Reject a resource over the default limit

- **WHEN** a caller creates a resource larger than 100 MiB without a higher explicit policy
- **THEN** Runtime rejects it before allocating attachment storage

#### Scenario: Resource references use the configured batch limit

- **WHEN** ready resource references exceed the configured total
- **THEN** Prompt admission rejects the batch before execution and returns the configured limit in a stable error response

#### Scenario: Keep batch and resource limits separate

- **WHEN** a batch contains files whose combined size is over 256 MiB
- **THEN** Runtime rejects the batch even when each individual file is below 100 MiB
