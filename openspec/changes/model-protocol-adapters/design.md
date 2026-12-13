# Design

## Context

当前 Core 已经有 `ModelPort`、`ModelPrompt`、`ModelChunk` 和模型配置端口，但 Integration 只有一个把配置、Bearer 认证、Chat Completions 请求体和 SSE 解析合在一起的 OpenAI-compatible 实现。配置、快照和 Catalog 还没有稳定表达模型所使用的协议，因此无法在不修改 Core 业务逻辑的情况下并列支持 Chat Completions、Messages 等协议。

本设计遵循 proposal.md 和变更规格：Core 只拥有协议中立的语义契约；HTTP、SSE、内容块、认证头和供应商特殊回放元数据属于协议执行边界。

## Goals / Non-Goals

**Goals:**

- 让一个协议实现可以服务多个 Provider 和模型。
- 让运行时按显式协议标识解析，未知协议不静默回退。
- 保持现有注入式 `ModelPort`、默认模型配置和调用方的兼容路径。
- 统一流式文本、推理、工具调用、用量、完成、取消和错误语义。
- 让快照、Catalog、错误和持久化数据只携带安全且有界的信息。
- 为 Chat Completions 和 Messages 提供可独立测试的真实协议实现。

**Non-Goals:**

- 不在本变更中引入 Provider SDK、统一所有 Provider 的认证方式，或实现供应商管理后台。
- 不把每个 Provider 建模成 Core 的子类，也不在 Core 中增加供应商名称分支。
- 不自动在协议之间进行请求格式猜测或失败回退。
- 不改变 Session 执行、重试调度和工具执行的整体生命周期；只提供稳定的模型调用语义。

## Decisions

### 1. 使用协议标识和协议注册表，而不是 Provider adapter 类

模型配置增加协议标识，运行时通过协议注册表解析 `chat-completions`、`messages` 等协议实现。协议实现读取统一的模型请求和 Provider 运行时配置，返回 `ModelChunk` 流；Provider 只出现在配置、Catalog 和错误上下文中。

这样可以让 DeepSeek、OpenAI-compatible 网关和其它实现复用 Chat Completions 或 Messages，而不会让 Core 依赖供应商 SDK。相比“每个 Provider 一个适配器类”，协议复用和组合边界更稳定；相比按 URL 猜协议，配置错误会尽早暴露且不会发送错误格式的请求。

### 2. 保持 `ModelPort` 为应用层唯一模型端口

应用层继续依赖 `ModelPort.prompt(ModelPrompt)`。新增的协议运行时负责解析配置并返回一个 `ModelPort`，已注入的 `ModelPort` 仍可直接传入应用。这样 Session、Coding Loop 和工具运行时不需要知道协议实现，迁移可以分阶段完成。

### 3. 在 Core 表达语义，在 Integration 表达线格式

Core 维护消息角色、文本、推理、图片附件、工具定义、工具调用、工具结果、工具选择、用量、完成原因和取消语义。Chat Completions 将这些语义映射为 messages/tools/tool calls；Messages 将其映射为 content blocks、thinking、tool_use 和 tool_result。Core 不暴露供应商 SDK 的 request/response 类型。

### 4. 将流解析约束作为协议实现的共同契约

每个协议实现必须保证工具参数增量为原始 JSON 字符串，事件按首次出现的 block/index 顺序产出，完成后不再产出事件；用量在完成前可选地产出。解析失败统一映射为 `NexumModelError`，并且只保留状态码、供应商错误码和有界摘要。

### 5. 配置和快照显式包含协议，但安全返回不包含凭证

模型定义和快照保存协议标识，并把协议相关的非敏感选项纳入配置摘要；凭证继续通过配置端口在请求边界解析。快照匹配同时校验模型 ID、协议、Kind、能力、端点、模型名和安全选项，避免 Session 静默切换到不兼容的模型或协议。

### 6. DeepSeek 作为 Messages 的配置剖面，而不是 Core 特例

DeepSeek 的默认 base URL、鉴权头、reasoning effort 和签名回放元数据由 Messages 协议的 Provider 配置剖面提供。协议实现只读取通用的 endpoint、headers、options 和 replay metadata；未来其它 Messages Provider 可以复用同一实现。供应商差异通过配置数据或 Integration 内的协议 profile 表达，不进入 Core 条件分支。

## Risks / Trade-offs

- [配置迁移风险] 现有配置没有协议字段 → 对缺省配置使用明确的兼容默认值，并在快照/canonical digest 中保持确定性；新配置和 Catalog 始终返回显式协议。
- [协议语义不完全等价] 不同协议对 thinking、图片和工具参数的表达不同 → 在协议边界声明能力并对不支持的选项返回稳定错误，不静默丢弃语义。
- [流解析复杂度上升] 两种协议需要分别处理 SSE、content block 和 replay metadata → 共享 HTTP/安全错误工具，但保留各协议独立的线格式解析器和测试。
- [公共 API 变更] 如果模型配置或 Catalog 的 HttpApi 公开协议字段 → 变更后立即从 `packages/client` 运行生成脚本，并把生成结果视为构建产物而非手工编辑目标。
- [部分输出重试] 流已产出可见内容后重试会造成重复输出 → 协议端口只报告失败，重试策略继续由既有 Core 执行层决定，并遵守已有 reliability 规格。

## Migration Plan

1. 先在 Core 增加协议标识、协议中立的运行时契约和快照/catalog 字段，保持缺省配置的兼容默认值。
2. 将现有 OpenAI-compatible 请求和流解析迁移为 Chat Completions 协议实现，并保留原工厂作为兼容入口。
3. 增加 Messages 协议和 DeepSeek 配置剖面，补齐协议级流、工具、thinking、取消、错误和回放测试。
4. 接入 Application、Server、Protocol、Client 的配置解析和安全返回；如 HttpApi 有改动，执行 `bun run generate`。
5. 完成包级测试、类型检查、根目录 `bun run check`、OpenSpec 验证和代码审查后合并。

回滚时保留旧的 Chat Completions 兼容工厂和缺省协议映射；新协议配置若无法解析则以稳定 unavailable 错误失败，不影响已注入 `ModelPort` 的调用路径。

## Open Questions

无。协议标识、运行时端口、兼容默认值和 DeepSeek 的配置剖面已足以拆分任务并开始实现。
