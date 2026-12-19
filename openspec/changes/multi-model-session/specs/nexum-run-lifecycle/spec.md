# Spec Delta

## MODIFIED Requirements

### Requirement: Runtime lifecycle SHALL distinguish recoverable and terminal states

Core SHALL 产生模型 Attempt、重试、取消、超时、断开、完成和失败的运行事实；Protocol SHALL 保持这些事实的身份、顺序、安全数据和本次 Run 冻结的 LLM/多模态模型快照；Application SHALL 只把最终 terminal settled 作为一次运行的终结信号。一次运行的 canonical 事件顺序 SHALL 为 `session.started`、`run.started`、工具生命周期事件、`run.completed`/`run.failed`/`run.cancelled`/`run.timeout` 和 `session.completed`。模型流 EOF、超时和取消 SHALL 触发对应终态，并释放活动执行记录。

#### Scenario: Retry remains active
- **WHEN** 当前模型步骤进入退避等待并将继续重试
- **THEN** Session SHALL 保持运行中，Protocol SHALL 发布包含 attempt、等待时间、willRetry 和模型角色的事件，Application SHALL 不得将运行显示为已完成

#### Scenario: Automatic work settles
- **WHEN** 当前运行不再有重试、压缩、工具或后续模型工作
- **THEN** Protocol SHALL 发布一次对应终态事件和一次 `run.settled` 兼容事件，并携带 completed、failed、cancelled 或 timeout 结果
- **AND** 任务计时、执行记录和 Run 模型快照 SHALL 进入对应终态，不得继续显示 running

#### Scenario: Event replay preserves lifecycle order
- **WHEN** Application 使用事件游标重新连接
- **THEN** Server SHALL 按稳定 sequence 重放生命周期事件，且不得生成重复的 settled 事件或重复执行已经完成的工具调用
- **AND** 重放的 Run 事件 SHALL 保留原始 LLM/多模态模型标识和配置摘要

#### Scenario: Timeout remains distinct from failure
- **WHEN** run 超过整体截止时间
- **THEN** Protocol SHALL 发布 `run.timeout`，公共错误码为 `NEXUM_RUN_TIMEOUT`，不得仅发布普通 `run.failed`

#### Scenario: Cancelled stream settles the execution
- **WHEN** 用户取消仍在等待模型流的 Session
- **THEN** Runtime SHALL 结束上游请求、发布 `run.cancelled` 和 `run.settled`，并将执行记录标记为 cancelled

#### Scenario: Recovery reuses the frozen model snapshot
- **WHEN** Runtime 重启后恢复一个已有的未完成 Run
- **THEN** Recovery SHALL 使用该 Run 持久化的模型快照解析 LLM 和多模态模型，不得重新读取当前 Runtime 默认选择
