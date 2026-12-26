# host-security-boundary Specification

## Purpose
为 Nexum 提供统一的 Host 资源风险与沙箱边界，使文件、Shell 及未来网络执行在进入权限和执行适配器时具有一致、可审计且不泄露敏感信息的语义。

## Requirements

### Requirement: Host requests expose normalized risk

Nexum SHALL derive a stable action, normalized resource, risk classification, and resource-space classification for every built-in Host request before permission evaluation. Requests classified as `external` SHALL require explicit consent; Goal mode and broad allow rules SHALL NOT silently bypass that consent.

#### Scenario: Normalize a file request

- **WHEN** a read or write request contains surrounding whitespace or Windows separators
- **THEN** the permission-facing resource uses the normalized representation
- **AND** the Host receives the original value needed for execution

#### Scenario: Classify network and credential-bearing Shell input

- **WHEN** a Shell command contains a network client, redirect, nested shell, or credential-bearing argument
- **THEN** the request is classified as high risk
- **AND** a broad allow rule cannot silently bypass the normal approval boundary

#### Scenario: Classify a Shell external path

- **WHEN** a Shell command reads, writes, searches, changes directory to, or redirects to a path outside the workspace and Session file-space
- **THEN** the request is classified as `external`
- **AND** the process is not created until explicit consent is granted

### Requirement: Sandbox Host enforces injected policy

Nexum SHALL allow Application to wrap a Host with an injected Sandbox policy that can deny actions and bound returned output without requiring a container runtime. The injected policy SHALL receive the classified resource space and SHALL be evaluated again immediately before Host execution.

#### Scenario: Deny a disallowed action

- **WHEN** a wrapped Host receives an action not present in its allowlist
- **THEN** it returns a stable denied ToolResult
- **AND** it does not invoke the underlying Host

#### Scenario: Bound oversized output

- **WHEN** the underlying Host returns output larger than the Sandbox policy limit
- **THEN** the wrapper returns a bounded output with a truncation marker
- **AND** it preserves the original success or failure status

#### Scenario: Reject a changed path at execution time

- **WHEN** a request classified inside the workspace resolves to an external target before execution
- **THEN** the Sandbox denies or reclassifies the request
- **AND** it does not invoke the underlying Host without a new external consent decision

### Requirement: Host cancellation completes cleanup

Nexum SHALL preserve cancellation and timeout semantics so a terminated Shell process is cleaned up before the caller receives its terminal result.

#### Scenario: Cancel a running Shell

- **WHEN** the Session cancellation signal aborts a Shell request
- **THEN** the Host terminates the process group within the cleanup bound
- **AND** the returned result uses the stable cancelled status without exposing raw process details
