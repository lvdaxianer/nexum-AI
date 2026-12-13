# Proposal

## Why

当前模型调用链把 OpenAI-compatible 请求、认证和流解析揉在单一实现中，新增模型供应商时容易把供应商细节泄漏到 Core、应用层和公共 API。现在需要把模型能力提升为面向协议和抽象的运行时，使同一协议可以承载多个 Provider，并让协议差异、模型元数据和凭证边界各自保持清晰。

## What Changes

- 在 Core 建立协议中立的模型请求、消息、增量、工具调用、用量和回放语义。
- 建立可注册、可解析的模型协议运行时；Provider 只负责身份、端点、凭证和能力配置，不作为 Core 中的适配器类型。
- 将现有 OpenAI-compatible 实现收敛为通用 Chat Completions 协议实现，并保留现有注入式 `ModelPort` 兼容性。
- 增加 Messages 协议实现，为 DeepSeek 等使用该协议的 Provider 提供配置和能力描述；协议实现负责内容块、thinking、工具调用和回放元数据的转换。
- 扩展模型配置、快照、Provider catalog 和错误语义，保证公共结果不泄漏凭证或原始上游响应。
- 在协议、集成、应用和服务边界增加真实流式、取消、错误、工具调用和多协议组合测试。

## Capabilities

### New Capabilities

- `model-protocol-adapters`: 通过协议抽象注册、解析和执行不同模型协议，并保持协议行为可组合、可取消、可回放。

### Modified Capabilities

- `provider-model-catalog`: Catalog 增加协议中立的模型协议与能力信息，同时继续只暴露安全元数据。
- `nexum-model-reliability`: 不同协议的流式错误统一为稳定的模型错误分类，并保持取消、重试边界和部分输出语义。

## Impact

- 影响 `packages/nexum-core` 的模型语义、协议注册和快照类型。
- 影响 `packages/nexum-integrations` 的 HTTP/SSE 协议实现与 Provider 配置。
- 影响 `packages/nexum-application` 的模型解析、catalog 和探针组合。
- 可能影响 Protocol、Server、Client 的模型配置和 catalog API；若公共 `HttpApi` 发生变化，必须重新生成 Client。
- 不引入供应商 SDK 作为 Core 运行时依赖；凭证仍只在协议执行边界可用。
