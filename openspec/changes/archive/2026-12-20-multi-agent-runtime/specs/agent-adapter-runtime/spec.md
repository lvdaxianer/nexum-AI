# Spec Delta

## Purpose

为 Nexum 提供面向抽象的 Agent 接入能力，使本地 fork、Codex、Claude、DeepSeek 以及外部 API Agent 都能通过统一的会话、事件和恢复语义运行。

## ADDED Requirements

### Requirement: Agent adapters SHALL be resolved by explicit identity

Runtime SHALL 根据显式 `adapterID` 和协议版本解析 Agent Adapter；未知、禁用或协议不匹配的 Adapter SHALL 返回稳定错误，不得猜测或静默切换。

#### Scenario: Resolve a registered adapter
- **WHEN** task 指定已注册且协议匹配的 Agent Adapter
- **THEN** Runtime 使用该 Adapter 创建 Agent Session

#### Scenario: Reject an unavailable adapter
- **WHEN** task 指定未知、禁用或协议不匹配的 Adapter
- **THEN** Runtime 返回稳定的 unavailable 错误，并且不启动 Provider 进程或请求

### Requirement: Agent sessions SHALL expose provider-neutral events

Adapter SHALL 将 Provider 的文本、工具、计划、问题、审批、进度、完成和失败事件转换为带有 Session、Task、Dispatch 关联信息的 Nexum AgentEvent。

#### Scenario: Stream a provider message
- **WHEN** Provider 产生文本增量和工具事件
- **THEN** Agent Session 按 Provider 顺序产生对应的统一事件

#### Scenario: Settle a provider turn
- **WHEN** Provider 报告 turn 完成或失败
- **THEN** Agent Session 只产生一个对应的 terminal event，并携带安全结果或错误分类

### Requirement: Built-in adapters SHALL cover local fork and the first provider batch

Runtime SHALL 提供 `LocalForkAdapter`、Codex、Claude、DeepSeek 和通用 HTTP Agent 的 Adapter 注册入口；Core 不得依赖这些 Adapter 的供应商类型。

#### Scenario: Preserve local fork behavior
- **WHEN** 未指定外部 Provider 且任务选择现有 local subAgent
- **THEN** Runtime 通过 `LocalForkAdapter` 创建 child Session，并保留现有生命周期和结果通知

#### Scenario: Register an external HTTP Agent
- **WHEN** 调用方注册协议版本、endpoint、角色、能力和 authRef
- **THEN** Agent 可被 Registry 发现和选择，但凭证值不出现在目录、事件或持久化配置中

### Requirement: Provider sessions SHALL support safe continuation

Agent binding SHALL 保存 Provider Session 标识和最后已接受/已结算的输入标识；同一逻辑 Session 继续执行时 SHALL 优先恢复原 Provider Session，并禁止重复提交已接受的 prompt。

#### Scenario: Resume a Codex thread
- **WHEN** Codex 进程重启但 Nexum 保存了可恢复的 thread 标识
- **THEN** Codex Adapter 恢复原 thread 后继续发送下一次输入

#### Scenario: Recover with a new provider session
- **WHEN** Provider Session 不可恢复或任务明确要求干净重试
- **THEN** Runtime 创建新的 Provider Session，并注入安全 checkpoint，而不是伪造旧对话历史

### Requirement: Adapter failures SHALL be observable and bounded

Adapter SHALL 将启动失败、认证失败、协议不支持、超时、取消和连接断开映射为稳定错误；外部请求 SHALL 具有超时、有限重试和幂等标识。

#### Scenario: Provider launch fails
- **WHEN** 本地 CLI 无法启动或外部 endpoint 不可达
- **THEN** Dispatch 进入可恢复的 failed 状态，并发布安全错误事件

#### Scenario: Duplicate external delivery
- **WHEN** 外部 Agent 用相同幂等标识重复提交结果
- **THEN** Runtime 返回原处理结果，不重复创建消息、事件或任务完成事实
