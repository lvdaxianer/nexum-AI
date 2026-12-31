# nexum-model-reliability Specification

## Purpose
为 Nexum 模型调用提供可区分、可取消、可恢复的失败语义，使短暂的上游故障能够安全重试，而认证、请求和响应错误不会被错误地重复发送。

## Requirements

### Requirement: Model failures SHALL expose stable retry classification

模型适配器 SHALL 将不同协议和 Provider 的失败转换为稳定的类别，并提供安全的上游状态信息；调用方 SHALL 能区分网络、超时、限流、上游服务、认证、无效请求、上下文超限和无效响应。

#### Scenario: Retryable upstream failure

- **WHEN** 模型请求因网络中断、请求超时、限流或上游服务暂时不可用而失败
- **THEN** 运行时 SHALL 将失败标记为可重试，并保留安全的重试等待信息

#### Scenario: Permanent request failure

- **WHEN** 模型请求因认证失败、无效请求、无效响应或未配置而失败
- **THEN** 运行时 SHALL 将失败标记为不可重试，并不得自动再次发送相同请求

#### Scenario: Context overflow

- **WHEN** 模型服务明确拒绝当前上下文大小
- **THEN** 运行时 SHALL 将失败标记为上下文超限，并交给上下文恢复流程处理

### Requirement: Model retry SHALL be bounded and cancellable

Core SHALL 按显式 RetryPolicy 执行有限次数的指数退避重试，支持抖动、最大等待时间和 AbortSignal；达到上限后 SHALL 返回原始稳定失败。

#### Scenario: Retry succeeds before the limit

- **WHEN** 首次模型请求发生可重试失败且后续请求成功
- **THEN** 运行时 SHALL 在不重复已产生可见增量的前提下完成当前模型步骤

#### Scenario: Retry limit is exhausted

- **WHEN** 连续可重试失败次数达到配置上限
- **THEN** 运行时 SHALL 停止自动重试并发布最终失败语义

#### Scenario: Cancellation during backoff

- **WHEN** 用户在重试等待期间取消 Session
- **THEN** 运行时 SHALL 中止等待和后续模型请求，并将 Session 收敛到 cancelled

### Requirement: Partial model output SHALL not be replayed automatically

当一次模型流已经产生 reasoning、text 或其它可见增量后发生失败，Core SHALL 不自动重新发送同一模型步骤，以避免重复输出或重复副作用。

#### Scenario: Stream fails after visible output

- **WHEN** 模型流已经产生至少一个增量后连接失败
- **THEN** 运行时 SHALL 保留已观察到的失败上下文并结束当前步骤，不得透明重放该请求

### Requirement: Model and tool calls SHALL have bounded waiting

Application 提供的模型请求、流读取和工具执行 SHALL 接受取消信号并具有可配置的总时限或空闲时限；超时 SHALL 转换为稳定、可观察的失败。模型流在已产生可见增量后仍 SHALL 继续遵守终止和取消边界，不能因等待上游结束标记而无限运行。

#### Scenario: Model stream becomes idle

- **WHEN** 模型流在配置的空闲时限内没有继续产生数据
- **THEN** 运行时 SHALL 取消该调用、关闭底层流资源并按超时策略处理，而不是无限等待

#### Scenario: Model stream closes after visible output

- **WHEN** 模型流已经产生至少一个可见增量并以干净 EOF 结束
- **THEN** 运行时 SHALL 将本次模型步骤结算为完成，不得因缺少 `[DONE]` 重试或卡住

#### Scenario: Tool execution exceeds its limit

- **WHEN** 工具执行超过配置的最大时限
- **THEN** 运行时 SHALL 发送工具失败结果或终止错误，并保留 Session 的可恢复终态

### Requirement: Shell execution SHALL settle within a bounded deadline

本地 Shell 工具 SHALL 使用默认且可配置的执行截止时间；达到截止时间、收到取消信号或输出流异常关闭时，工具调用 SHALL 返回稳定结果，不得无限等待。

#### Scenario: Shell command exceeds the deadline

- **WHEN** Shell 命令在配置的截止时间内没有退出
- **THEN** 运行时 SHALL 终止该命令及其子进程，并返回可识别的超时失败

#### Scenario: Shell command is cancelled

- **WHEN** Session 在 Shell 执行期间被用户取消
- **THEN** 运行时 SHALL 终止该命令及其子进程，并返回 cancelled 结果

#### Scenario: Shell output stream does not close

- **WHEN** Shell 子进程已经退出但 stdout 或 stderr 仍被后台子进程保持打开
- **THEN** 运行时 SHALL 在清理截止时间内结束输出读取并结算工具调用，不得继续等待 EOF

### Requirement: Model terminal failures SHALL preserve structured diagnostics

模型适配器在最终失败时 SHALL 返回统一错误码和错误类型，并将安全的 `phase`、`errorName`、HTTP 状态、请求大小或 Provider request ID 作为可选诊断字段传递到运行终态。

#### Scenario: Fetch failure after bounded retries
- **WHEN** 模型请求在没有可见增量时连续三次在 fetch 阶段失败
- **THEN** Runtime 发布 `NEXUM_MODEL_NETWORK_ERROR`，类型为 `network`，并保留 `phase=fetch` 和安全请求大小

#### Scenario: Authentication failure is not hidden
- **WHEN** Provider 返回 401 或 403
- **THEN** Runtime 发布认证错误类型，不得将其转换为网络错误或通用 Coding Loop 错误
