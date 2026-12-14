# model-protocol-adapters Specification

## Purpose

为模型调用提供稳定的协议抽象，使多个 Provider 可以复用同一协议实现，同时让 Core、应用和公共接口不依赖任何供应商 SDK 或供应商专属类型。

## Requirements

### Requirement: Protocol implementations SHALL be selected by explicit protocol identity

运行时 SHALL 根据模型配置中的显式 Adapter 标识选择实现，并使用显式 Protocol 标识校验其线协议；未注册或不支持的 Adapter/Protocol 组合 SHALL 以稳定的不可用错误结束，且不得静默回退到另一实现。

#### Scenario: Resolve a registered protocol

- **WHEN** 模型配置包含已注册的 Adapter 标识和该 Adapter 支持的协议标识
- **THEN** 运行时使用该 Adapter 实现构造请求
- **AND** Provider 标识只用于端点、凭证和模型能力配置

#### Scenario: Reject an unknown protocol

- **WHEN** 模型配置包含未注册的 Adapter、未知协议或不匹配的组合
- **THEN** 请求以不可用的稳定模型错误结束
- **AND** 运行时不得尝试另一 Adapter、协议或猜测请求格式

### Requirement: Protocol requests SHALL use provider-neutral model semantics

协议边界 SHALL 接收统一的消息、工具、工具选择、取消信号和模型选项语义，并将其转换为协议自己的线格式；Core SHALL 不依赖 Provider SDK 类型。

#### Scenario: Convert a mixed conversation

- **WHEN** 请求包含系统消息、用户消息、助手文本、推理内容、工具调用和工具结果
- **THEN** 协议实现按其公开协议规则生成等价的上游请求
- **AND** 未支持的语义以可识别的不支持选项错误返回

### Requirement: Streaming protocol output SHALL have stable ordering and termination

协议实现 SHALL 将上游流转换为稳定的文本、推理、工具调用、用量和完成事件；工具参数增量 SHALL 保持原始 JSON 字符串，完成事件后不得产生新的事件。协议实现 SHALL 同时识别协议终止事件和干净 EOF，并在任一正常终止路径只产生一个完成事件。

#### Scenario: Stream text and a tool call

- **WHEN** 上游交错返回文本增量、工具参数增量和用量
- **THEN** 调用方观察到保持上游顺序的语义事件
- **AND** 工具参数可被重新拼接为原始 JSON

#### Scenario: Complete a stream

- **WHEN** 上游返回终止原因、协议终止事件或干净 EOF
- **THEN** 运行时先发布完整的安全用量（若有）再发布唯一完成事件
- **AND** 完成事件之后的上游数据被忽略或视为无效响应

### Requirement: Protocol execution SHALL preserve cancellation and replay state

协议实现 SHALL 尊重 AbortSignal，并保留恢复下一次请求所需的安全消息标识、签名和供应商元数据；取消或失败不得伪装成成功完成。取消或超时时 SHALL 释放响应 reader 和上游请求资源。

#### Scenario: Cancel an active request

- **WHEN** 调用方在流式请求期间触发 AbortSignal
- **THEN** 上游请求和流读取被中止
- **AND** 调用方得到可区分的取消结果
- **AND** 底层 reader 在有限时间内被关闭

#### Scenario: Resume with protocol metadata

- **WHEN** 下一次请求包含上一轮产生的协议回放元数据
- **THEN** 协议实现将其放回对应的消息或内容块
- **AND** 不会生成新的伪造标识或丢弃必要签名

### Requirement: Public model metadata SHALL be safe and protocol-neutral

Model snapshots, Catalogs, and error results SHALL expose only stable model, protocol, capability, usage, and bounded context-limit metadata; they SHALL NOT expose credentials, authorization headers, or raw response bodies. Context limits SHALL be optional so legacy adapters remain compatible, and the metadata SHALL be sufficient for Core to select a local compaction threshold without a Provider SDK or remote token-counting request.

#### Scenario: Publish a configured model

- **WHEN** a caller reads a model snapshot or Provider catalog
- **THEN** the result contains model and protocol identifiers, capability information, and any verified context window or maximum output limit
- **AND** the result does not contain credential, authorization header, or unfiltered Provider configuration

#### Scenario: Preserve a legacy model snapshot

- **WHEN** a Session uses a snapshot created before context limits were supported
- **THEN** the snapshot remains valid with absent context-limit fields
- **AND** Core uses its local 3,000-token fallback policy

#### Scenario: Sanitize an upstream failure

- **WHEN** an upstream error body contains credential-shaped text or over-sized diagnostic content
- **THEN** the public error keeps only a stable category and bounded safe information
- **AND** raw response content and token-counting endpoint details do not enter persisted events or API responses
