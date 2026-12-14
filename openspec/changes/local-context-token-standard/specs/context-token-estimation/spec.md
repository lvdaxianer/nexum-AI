# Spec Delta

## Purpose

为不同模型协议和 Provider 提供统一、可诊断且不依赖远程计数接口的完整上下文 token 估算能力，使压缩可以在发送模型请求前稳定判断，而不会因为计数网络请求造成额外延迟。

## ADDED Requirements

### Requirement: Context token estimation SHALL be local and deterministic

系统 SHALL 在本地完成上下文 token 估算；估算器不得调用 Provider 的计数 HTTP 接口、读取 API credential 或等待远程响应。

#### Scenario: Estimate without network access

- **WHEN** Core 在发送模型请求前估算一个完整 `ModelPrompt`
- **THEN** 估算在本地完成并返回结果
- **AND** 估算期间不产生任何网络请求

#### Scenario: Provider exposes only a remote counter

- **WHEN** Provider 没有可嵌入本地的 tokenizer、词表或离线规则
- **THEN** 系统使用协议级本地估算
- **AND** 系统不得调用 Provider 的 `count_tokens`、`countTokens` 或等价远程接口

### Requirement: Estimation SHALL cover the complete model-visible prompt

估算 SHALL 覆盖即将发送给模型的消息、推理内容、工具调用、工具结果、工具定义、附件和协议序列化开销；图片不得按 base64 字符长度计数。

#### Scenario: Count mixed conversation content

- **WHEN** Prompt 同时包含 system、user、assistant reasoning、tool call 和 tool result
- **THEN** 估算结果的 breakdown 分别反映这些内容
- **AND** 删除任一内容后总数和对应分项下降

#### Scenario: Count tools and attachments

- **WHEN** Prompt 包含工具名称、描述、参数 schema、tool choice 和图片附件
- **THEN** 估算包含工具定义、协议开销和图片规则对应的 token
- **AND** 图片 base64 长度变化不会直接线性增加文本 token 数

### Requirement: Estimation result SHALL expose bounded source and breakdown

估算结果 SHALL 返回非负 `inputTokens`、`source`、`confidence` 和受限 breakdown；source SHALL 区分 Provider 本地算法、协议估算和 Core fallback。

#### Scenario: Use an embedded provider tokenizer

- **WHEN** 当前 Provider/model 有已加载的本地 tokenizer 或词表
- **THEN** 系统使用该本地算法并返回 `source: "provider"`、`confidence: "exact"`

#### Scenario: Use protocol fallback

- **WHEN** 当前 Provider/model 没有本地 exact tokenizer
- **THEN** 系统使用对应协议的 serializer-aware 估算
- **AND** 返回 `source: "protocol"`、`confidence: "conservative"`

#### Scenario: Use Core fallback

- **WHEN** 当前 ModelPort 没有协议 estimator 或本地 estimator 发生可恢复错误
- **THEN** 系统使用 Core heuristic fallback
- **AND** 返回 `source: "heuristic"`、`confidence: "conservative"`

### Requirement: Active compaction SHALL use the local estimate before model execution

当主动压缩已启用时，Core SHALL 使用完整 ModelPrompt 的本地 `inputTokens` 与阈值比较；估算达到或超过阈值时 SHALL 在下一次模型请求前开始压缩。

#### Scenario: Reach the default threshold

- **WHEN** 默认主动压缩阈值为 3000 且完整 Prompt 估算为 3000 或更高
- **THEN** Core 在发送下一次模型请求前发布 `context.compaction.started`
- **AND** 事件包含估算 token 数、source、confidence 和受限 breakdown

#### Scenario: Stay below the threshold

- **WHEN** 完整 Prompt 估算为 2999 且没有强制 overflow recovery
- **THEN** Core 不执行主动压缩
- **AND** 模型请求继续使用未压缩上下文

#### Scenario: Explicitly disable active compaction

- **WHEN** 用户或环境显式将压缩阈值设置为 0 或无效值
- **THEN** Core 不执行主动压缩
- **AND** 不因缺少 token estimator 而自动发起远程计数请求

### Requirement: Provider usage SHALL calibrate but not gate admission

Provider 返回的 prompt usage SHALL 只用于请求完成后的校准和遥测；发送前的压缩准入不得等待或依赖 Provider usage。

#### Scenario: Compare estimate with returned usage

- **WHEN** 本地估算为 400 且完成事件返回 `promptTokens: 420`
- **THEN** run usage 保留 Provider usage 和本地估算值及其差异
- **AND** 下一次发送前仍直接使用本地估算路径
