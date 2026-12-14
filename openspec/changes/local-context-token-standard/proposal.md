# Proposal

## Why

当前压缩触发使用 demo 内部的字符数启发式，无法覆盖不同模型协议实际发送的工具定义、工具结果、推理内容、图片和协议开销，因此同一条历史在不同适配器上的上下文体量会被错误估算。这个问题已经表现为旧 Session 发送后长时间空白、压缩未及时触发；现在需要把 token 计算定义成可验证的本地标准。

## What Changes

- 在 Core 定义统一的 `ModelPrompt -> NexumContextTokenEstimate` 本地估算契约。
- 将 `ContextCompactionPort` 限定为摘要职责，压缩准入改为读取完整模型 Prompt 的标准估算。
- 为 Chat Completions、Responses、Messages 三种协议复用真实 serializer 实现本地协议级计算。
- 为 9 个官方 Provider adapter 提供本地 tokenizer、词表或模型规则的扩展点；没有公开本地算法时使用协议级保守估算。
- **BREAKING** 禁止 token estimator 调用任何 Provider 的 `count_tokens`、`countTokens` 或其他远程计数接口。
- 保留 Provider 响应 usage 作为事后校准数据，不让它参与发送前压缩判断。
- 保留默认主动压缩阈值 3000，并让压缩开始、完成和失败状态继续复用现有聊天思考反馈。

## Capabilities

### New Capabilities

- `context-token-estimation`: 为完整模型输入提供本地、协议感知、可分项诊断的 token 估算能力。

### Modified Capabilities

- `model-protocol-adapters`: 协议适配器必须提供统一的本地 token estimator，并保持协议选择和 Provider 适配边界。
- `provider-model-catalog`: 模型元数据需要能够声明本地 tokenizer/计数规则、上下文窗口和输出预留信息，但不得暴露凭证或触发远程计数请求。
- `chat-surface`: 压缩期间继续显示现有思考动画和可识别的“压缩中”状态，禁止出现空白运行态。

## Impact

- 影响 `packages/nexum-core` 的模型端口、压缩准入和运行用量事件。
- 影响 `packages/nexum-integrations` 的三个协议 serializer、官方 Provider adapter 和本地计数器注册表。
- 影响 `packages/nexum-application` 与 `packages/nexum-test` 的 runtime 装配，删除重复字符估算。
- 影响 Core、Integration、Application、Protocol 和 demo 测试；如不新增公共 HTTP 字段则无需重新生成 client。
- 不新增 token 计数网络请求，不依赖 Provider SDK 或 API credential，不改变现有模型生成请求的发送路径。
