# nexum-run-lifecycle Delta Specification

## MODIFIED Requirements

### Requirement: Runtime lifecycle SHALL distinguish recoverable and terminal states

Core SHALL 将执行前的 Session 读取、模型快照解析、历史加载和工具目录准备等失败纳入同一运行生命周期。只要执行已经完成 admission 并取得 execution claim，任何后续失败 SHALL 发布一次安全的失败终态事件，Session SHALL 不得继续保持 `running`，execution claim SHALL 进入失败终态。

#### Scenario: Model snapshot becomes unavailable before the model call

- **WHEN** Session 保存的模型快照无法解析为当前可用模型
- **THEN** Core SHALL publish the normal failed lifecycle events, including `session.failed`, `run.usage` and `run.settled` with result `failed`
- **AND** Session SHALL enter `failed` instead of remaining `running`
- **AND** the execution claim SHALL be settled as `failed`
- **AND** Core SHALL NOT call the model port

#### Scenario: Retry remains active

- **WHEN** 当前模型步骤进入退避等待并将继续重试
- **THEN** Session SHALL 保持运行中，Protocol SHALL 发布包含 attempt、等待时间和 willRetry 的事件，Application SHALL 不得将运行显示为已完成

#### Scenario: Automatic work settles

- **WHEN** 当前运行不再有重试、压缩、工具或后续模型工作
- **THEN** Protocol SHALL 发布一次对应终态事件和一次 `run.settled` 兼容事件，并携带 completed、failed、cancelled 或 timeout 结果
- **AND** 任务计时与执行记录 SHALL 进入对应终态，不得继续显示 running

#### Scenario: Event replay preserves lifecycle order

- **WHEN** Application 使用事件游标重新连接
- **THEN** Server SHALL 按稳定 sequence 重放生命周期事件，且不得生成重复的 settled 事件或重复执行已经完成的工具调用

#### Scenario: Timeout remains distinct from failure

- **WHEN** run 超过整体截止时间
- **THEN** Protocol SHALL 发布 `run.timeout`，公共错误码为 `NEXUM_RUN_TIMEOUT`，不得仅发布普通 `run.failed`

#### Scenario: Cancelled stream settles the execution

- **WHEN** 用户取消仍在等待模型流的 Session
- **THEN** Runtime SHALL 结束上游请求、发布 `run.cancelled` 和 `run.settled`，并将执行记录标记为 cancelled
