# Spec Delta

## ADDED Requirements

### Requirement: Protocol adapters SHALL expose a local context token estimator

已注册的模型协议适配器 SHALL 为其协议中立的 `ModelPrompt` 提供本地 context token estimator；该能力 SHALL 复用协议真实序列化语义，并不得引入 Provider 远程计数请求。

#### Scenario: Estimate a Chat Completions request

- **WHEN** 运行时选择 Chat Completions 协议并估算包含消息、工具和附件的 Prompt
- **THEN** estimator 按 Chat Completions 的消息、工具定义和协议字段计算本地结果
- **AND** estimator 不调用上游 HTTP 接口

#### Scenario: Estimate a Responses request

- **WHEN** 运行时选择 Responses 协议并估算包含 reasoning、function call 和 function output 的 Prompt
- **THEN** estimator 按 Responses input item 语义计算本地结果
- **AND** 结果使用统一的 Core token estimate 结构

#### Scenario: Estimate a Messages request

- **WHEN** 运行时选择 Messages 协议并估算包含 thinking、tool_use、tool_result 或图片的 Prompt
- **THEN** estimator 按 Messages content block 语义计算本地结果
- **AND** 不因 Provider 仅提供远程 count API 而发起额外请求

### Requirement: Adapter resolution SHALL preserve estimator capability

动态解析的 Provider adapter 和 configured ModelPort SHALL 透传其协议 estimator；缺少本地 exact tokenizer 时 SHALL 回退协议估算，而不得静默切换模型或协议。

#### Scenario: Resolve a configured official adapter

- **WHEN** Session 使用一个已配置的官方 Provider adapter
- **THEN** configured ModelPort 暴露该 adapter 对应的本地 estimator
- **AND** estimator 使用 Session 固定的 model snapshot

#### Scenario: Unknown local tokenizer

- **WHEN** 官方 adapter 没有当前 model 的本地 tokenizer
- **THEN** adapter 仍暴露协议级 estimator
- **AND** 运行时不调用另一个 Provider、协议或远程计数服务
