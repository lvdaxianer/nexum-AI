# attachment-limits Specification

## Purpose

为附件选择、Prompt 校验和附件资源上传提供同一份服务端权威限制配置。

## Requirements

### Requirement: Server SHALL expose effective attachment limits

Server SHALL normalize attachment limits at startup and expose them through
`GET /api/experimental/nexum/attachment-limits`. The response SHALL include
`maxFileBytes`, `maxBatchBytes`, `maxAttachments`, and `maxInlineImageBytes`.

#### Scenario: Use default limits

- **WHEN** the host omits attachment limit options
- **THEN** Server returns 100 MiB per file, 256 MiB per batch, 10 attachments, and 20 MiB inline image safety ceiling

#### Scenario: Use configured limits

- **WHEN** the host configures file and batch byte limits
- **THEN** Server returns those effective values and applies them to Prompt and resource validation

### Requirement: Invalid attachment limits SHALL fail closed at startup

Server SHALL reject zero, negative, fractional, unsafe, or otherwise invalid
attachment limit options before accepting requests.

#### Scenario: Reject a non-positive limit

- **WHEN** the host configures `attachmentMaxFileBytes` or `attachmentMaxBatchBytes` as zero or negative
- **THEN** Server startup fails with a caller-safe option-specific error

### Requirement: Clients SHALL preserve compatibility when discovery is unavailable

The default adapter SHALL expose the limits endpoint, while ChatSurface SHALL
fallback to the documented defaults when an older adapter omits the capability
or the endpoint fails. The fallback SHALL preserve the Prompt and selected
attachments.

#### Scenario: Use a legacy adapter

- **WHEN** a host provides an adapter without attachment limit discovery
- **THEN** ChatSurface continues with the documented defaults

#### Scenario: Recover from a discovery failure

- **WHEN** the limits request fails after the user selected an attachment
- **THEN** ChatSurface keeps the selected attachment and shows a caller-safe fallback notice
