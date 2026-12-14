# Spec Delta

## MODIFIED Requirements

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
