# Spec Delta

## ADDED Requirements

### Requirement: Server SHALL expose one authoritative attachment size configuration

Server SHALL accept optional single-file and batch attachment byte limits, apply safe defaults of 100 MiB and 256 MiB, validate them as positive finite integers, and expose the effective values through a read-only experimental endpoint.

#### Scenario: Defaults are used when limits are omitted

- **WHEN** the service starts without attachment size options
- **THEN** the limits endpoint returns `maxFileBytes` 100 MiB and `maxBatchBytes` 256 MiB

#### Scenario: Custom limits are returned

- **WHEN** the service starts with valid custom limits
- **THEN** the limits endpoint returns those exact byte values and all attachment validation uses them

#### Scenario: Invalid limits fail fast

- **WHEN** a configured limit is zero, negative, non-finite, or non-integral
- **THEN** service startup rejects the configuration with a caller-safe configuration error

### Requirement: Attachment validation SHALL use the authoritative limits

Server SHALL validate inline Prompt attachments, resource references, and resource uploads against the effective limits; ChatSurface SHALL consume the same limits for local validation and user-facing size messages. The inline image safety ceiling MAY remain 20 MiB and SHALL be returned explicitly as `maxInlineImageBytes`.

#### Scenario: Frontend and backend reject the same generic file boundary

- **WHEN** a generic file is exactly at or one byte above `maxFileBytes`
- **THEN** both client-side validation and Server validation accept the boundary value and reject the larger value with the configured limit in the message

#### Scenario: Frontend and backend reject the same batch boundary

- **WHEN** the selected attachments or referenced resources total exactly at or one byte above `maxBatchBytes`
- **THEN** both sides accept the boundary value and reject the larger value with the configured limit in the message

#### Scenario: Inline image keeps its explicit safety ceiling

- **WHEN** an image exceeds `min(maxFileBytes, maxInlineImageBytes)`
- **THEN** client and Server reject it before model execution and explain the effective image limit

### Requirement: Attachment limit discovery SHALL remain backward compatible

ChatProtocolAdapter SHALL expose attachment limit discovery as an optional capability. ChatSurface SHALL use the same default values when an older adapter does not implement the capability or the discovery request fails, and SHALL preserve selected files and prompt text on validation or discovery failure.

#### Scenario: Older adapter omits discovery

- **WHEN** a host provides an adapter without attachment limit discovery
- **THEN** ChatSurface validates with the documented defaults and remains usable

#### Scenario: Discovery fails after files are selected

- **WHEN** the limits request fails while the composer contains selected files
- **THEN** ChatSurface keeps the selected files and shows a retryable safe notice without silently discarding them
