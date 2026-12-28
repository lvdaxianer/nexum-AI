# plugin-hook-protocol Specification

## Purpose
为产品提供可扩展的 Plugin Hook 标准：在 Session 级别原样透传产品自定义上下文和 Runtime 事件，让第三方自行实现统计、聚合、计费或外部系统对接，而不把业务维度和 token 统计实现耦合进 Nexum。

## Requirements

### Requirement: Hook exports declare a stable subscription contract

Plugin manifests SHALL be able to declare a Hook export with protocol version, `session` scope, and subscribed Runtime event types. The first protocol version SHALL keep Hook delivery aligned with the Session that owns the opaque extension context.

#### Scenario: Session-level Hook is declared

- **WHEN** a Plugin manifest declares a Hook export with `scope: "session"` and one or more Runtime event types
- **THEN** the Plugin summary exposes that declaration without executing the Plugin entrypoint

### Requirement: Session extension context is opaque and transparent

The host MAY attach a JSON-compatible `extensionContext` object to a Session. Nexum SHALL carry the object unchanged to matching Plugin Hook events and SHALL NOT require or interpret business fields.

#### Scenario: Product-specific context reaches a Hook

- **WHEN** a Session is created with an `extensionContext` object
- **THEN** every matching event for that Session contains the same context object
- **AND** Nexum does not rename, filter, calculate, or otherwise interpret its fields

### Requirement: Hook events use a versioned envelope

Each Plugin Hook event SHALL include a protocol version, stable event ID, event type, occurrence time, Session identity, optional Run correlation fields, the opaque Session extension context, and event-specific data.

#### Scenario: Hook receives a model event

- **WHEN** a Runtime event matches a subscribed Hook
- **THEN** the Hook receives the versioned envelope and can correlate the event to its Session and Run without querying Nexum internals

### Requirement: Hooks are observational extensions

Hook execution SHALL NOT mutate the event, alter model decisions, or change the primary Run result. A Hook failure SHALL be isolated from the primary Runtime execution and SHALL be exposed through Plugin diagnostics.

#### Scenario: Hook handler fails

- **WHEN** a subscribed Hook rejects while handling an event
- **THEN** the Session or Run keeps its existing result
- **AND** the Plugin Runtime records a stable diagnostic for the failed Hook

### Requirement: Nexum does not implement token metering

The Hook protocol SHALL allow Provider-reported model usage to be forwarded as optional event data, but Nexum SHALL NOT calculate, aggregate, price, persist, or report token consumption. Products and Plugins own those behaviors.

#### Scenario: Provider usage is absent

- **WHEN** a model Provider does not return usage data
- **THEN** the Hook event leaves usage absent or marks it unavailable
- **AND** Nexum does not create an estimated token value

### Requirement: Capability activation SHALL emit auditable lifecycle facts

Skill、Plugin 和 MCP 的发现、trust 变化、激活请求、批准、拒绝和失败 SHALL 产生带稳定 capability identity 的安全事件。

#### Scenario: Capability activation is rejected
- **WHEN** capability 因 trust 或 permission policy 被拒绝
- **THEN** Runtime 发布拒绝事实并包含稳定拒绝原因
- **AND** 不发布 secret、内部路径或原始异常

### Requirement: Hook execution SHALL not replace authorization

Capability hook 的失败、超时或 fail-open 行为不得成为高风险工具的唯一安全屏障；高风险工具 SHALL 继续经过 Permission Broker。

#### Scenario: Hook fails before a dangerous tool
- **WHEN** hook 失败或超时且工具属于高风险操作
- **THEN** Permission Broker 仍决定是否允许工具
- **AND** Hook 失败不得被解释为授权成功

### Requirement: Runtime SHALL compose host and Plugin Loop Hooks
Application Runtime SHALL accept an optional host Loop Hook and execute it together with the active Plugin Loop Hooks for the same lifecycle input. The combined result SHALL preserve Plugin and host runtime messages in deterministic order.

#### Scenario: Host and Plugin hooks both return runtime messages
- **WHEN** a lifecycle phase is executed with a host Hook and an active Plugin Hook
- **THEN** both Hooks are invoked for that phase
- **AND** the returned runtime messages contain Plugin messages first and host messages second

#### Scenario: Host Hook is omitted
- **WHEN** a lifecycle phase is executed without a host Hook
- **THEN** active Plugin Hooks retain their existing behavior and result
