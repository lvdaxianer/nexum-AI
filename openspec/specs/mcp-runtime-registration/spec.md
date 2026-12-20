# MCP Runtime Registration

## Purpose

Define the unified Runtime registration model for remote HTTP and local stdio MCP
servers, including Global and Session scope, lifecycle, safe snapshots, and
scoped identity.

## Requirements

### Requirement: Runtime SHALL register both remote and local MCP servers

Runtime SHALL accept remote HTTP MCP configurations and local stdio MCP configurations
through the same registration capability, while selecting the transport-specific
connector from the configuration.

#### Scenario: Register a remote HTTP MCP server

- **WHEN** a caller registers a valid MCP server with an HTTP URL
- **THEN** Runtime stores the safe configuration and starts the remote HTTP connection
- **AND** the server appears in the MCP status snapshot

#### Scenario: Register a local stdio MCP server

- **WHEN** a caller registers a valid MCP server with a command and argument list
- **THEN** Runtime starts the local stdio connection on the Runtime host
- **AND** the server appears in the same MCP status snapshot as remote servers

### Requirement: MCP registration SHALL support Global and Session scopes

Runtime SHALL support a Global scope visible to all Sessions and a Session scope visible
only to the specified Session. A registration without an explicit scope SHALL use Global.

#### Scenario: Global registration is visible to all Sessions

- **WHEN** a caller registers an MCP server with Global scope
- **THEN** every Session can resolve Tools from that connected server
- **AND** the registration can be restored from Runtime persistence

#### Scenario: Session registration is isolated

- **WHEN** a caller registers an MCP server with Session scope for Session A
- **THEN** Session A can resolve its MCP Tools
- **AND** Session B cannot see or execute those MCP Tools

### Requirement: Session-scoped MCP registrations SHALL follow Session cleanup

Runtime SHALL disconnect and remove Session-scoped MCP registrations when their owning
Session is closed, and SHALL NOT persist executable connections or credentials as Session
registration metadata.

#### Scenario: Closing a Session releases its MCP connection

- **WHEN** the owner closes a Session containing a Session-scoped MCP registration
- **THEN** Runtime closes the transport and removes the registration from the active catalog
- **AND** a later Session cannot resolve the released MCP Tool

#### Scenario: Runtime restart does not restore a transient Session registration

- **WHEN** Runtime restarts after a Session-scoped MCP registration was created without durable Session state
- **THEN** the registration is absent from the restored Global MCP list

### Requirement: MCP status snapshots SHALL expose unified safe state

Runtime SHALL expose the same status vocabulary for HTTP and stdio MCP servers, including
scope, transport, connection state, retry information, credential state and safe error summaries.

#### Scenario: Snapshot distinguishes transport and scope

- **WHEN** Runtime lists one Global HTTP server and one Session stdio server
- **THEN** the snapshot identifies each server's transport and scope
- **AND** the snapshot does not include command environment secrets or authorization credentials

#### Scenario: Snapshot reports connection progress

- **WHEN** an MCP connection is pending, retrying, connected, disabled, awaiting authorization, missing a credential, authentication-failed or failed
- **THEN** the snapshot reports the corresponding state and any safe retry or error details

### Requirement: Runtime SHALL retry only transient connection failures

Runtime SHALL apply a bounded backoff retry policy only to errors classified as transient connection failures.

#### Scenario: Authentication and configuration failures do not retry

- **WHEN** an enabled MCP connection fails because authorization is required, a credential is missing or rejected, or configuration is invalid
- **THEN** Runtime publishes the corresponding safe state
- **AND** Runtime does not schedule automatic connection retries

### Requirement: Disabled MCP Servers SHALL never reconnect automatically

Runtime SHALL treat a persisted disabled state as stronger than any pending connection or retry state.

#### Scenario: Disabled Server ignores manual retry

- **WHEN** a caller requests `connect` or `retry` for a disabled MCP Server
- **THEN** Runtime keeps the Server disabled
- **AND** Runtime does not invoke the Connector until the Server is explicitly enabled

#### Scenario: Disable cancels active connection work

- **WHEN** an operator disables an MCP Server while it is connected, connecting or retrying
- **THEN** Runtime closes or aborts active transport work, cancels pending retry work and publishes `disabled`
- **AND** no late connection result can change the Server back to `connected`

### Requirement: MCP registration SHALL be idempotent by scoped identity

Runtime SHALL treat a repeated registration with the same scope, server ID and equivalent
configuration as idempotent, and SHALL reject a conflicting configuration instead of
silently replacing the active registration.

#### Scenario: Repeated Global registration is idempotent

- **WHEN** the same Global server ID is registered with an equivalent normalized configuration
- **THEN** Runtime keeps one registration and returns its current lifecycle state

#### Scenario: Global and Session registrations do not collide

- **WHEN** the same server ID is registered once globally and once for a Session
- **THEN** Runtime treats them as distinct scoped registrations
- **AND** each registration has its own visibility and lifecycle

#### Scenario: Conflicting registration is rejected

- **WHEN** an existing scoped server ID is registered with a different normalized configuration
- **THEN** Runtime returns a stable conflict error
- **AND** the existing registration remains unchanged

### Requirement: MCP public views SHALL never expose credentials

Runtime SHALL reject credential-shaped values in public MCP configuration and SHALL omit
OAuth tokens, Authorization headers, cookies, secrets, API keys and credential contents
from status snapshots, events, directory listings and ordinary logs.

#### Scenario: Credential-shaped HTTP configuration is rejected

- **WHEN** a caller attempts to register an HTTP MCP configuration containing an Authorization header or credential-shaped value
- **THEN** Runtime rejects the registration with a stable validation error
- **AND** the rejected secret value is absent from the error response

#### Scenario: OAuth state remains in the credential store

- **WHEN** an OAuth-enabled MCP connection obtains an access or refresh token
- **THEN** Runtime stores it only in the credential store
- **AND** MCP list, status and tool responses do not contain the token

### Requirement: MCP registration SHALL support reversible enable and disable updates

Runtime SHALL allow an existing MCP registration to be disabled or enabled without
changing its scoped identity or connection configuration.

#### Scenario: Disabling a Global MCP stops and persists the registration state

- **WHEN** an operator disables a Global MCP Server
- **THEN** Runtime closes its active transport, cancels retry work, publishes `disabled`, and persists the disabled state
- **AND** the disabled server remains visible to every Session

#### Scenario: Enabling a Global MCP reconnects and persists the registration state

- **WHEN** an operator enables a disabled Global MCP Server
- **THEN** Runtime persists the enabled state and starts the normal connection lifecycle
- **AND** the server becomes `pending` or `connected` without creating a duplicate registration

#### Scenario: Disabling a Session MCP does not alter Global configuration

- **WHEN** an operator disables a Session-scoped MCP Server
- **THEN** Runtime stops only that Session-scoped transport and updates only that scoped registration
- **AND** the Global configuration store is unchanged

### Requirement: MCP registration SHALL expose a verifiable manifest

每个 MCP server SHALL 暴露稳定 ID、transport、来源、版本或 config digest、tools/resources/prompts 能力和声明权限；manifest 不完整时不得静默激活。

#### Scenario: Inspect an MCP server before activation
- **WHEN** 调用方读取 MCP server detail
- **THEN** 响应包含来源、transport、能力摘要和声明权限
- **AND** 不暴露 credential 内容

### Requirement: MCP trust SHALL gate activation policy

MCP server SHALL 有可观察 trust 状态；unknown 或 digest 变化的 server SHALL 按策略要求显式审核，且 trust 不得绕过单次工具 Permission。

#### Scenario: Changed MCP config requires review
- **WHEN** 已登记 MCP 的配置 digest 变化
- **THEN** server 进入 review-required 或 unavailable 状态
- **AND** Runtime 不得自动恢复旧授权到新配置

### Requirement: Session SHALL pin MCP capability identity

Session 使用 MCP capability 时 SHALL 记录 server identity、manifest digest 和 activation scope，使恢复后的 Session 能判断能力是否仍是同一版本。

#### Scenario: Restore a Session with a missing MCP version
- **WHEN** Session 恢复时绑定的 MCP digest 不再存在
- **THEN** Session 暴露安全的 capability unavailable 状态
- **AND** 不自动调用替代 MCP server
