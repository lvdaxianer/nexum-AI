# nexum-run-lifecycle Specification

## Purpose
为 Nexum 的一次 Session 运行建立跨 Core、Protocol 和 Application 的统一生命周期，让客户端能够区分正在重试、已经失败和最终 settled，并能从已有上下文安全继续运行。

## Requirements

### Requirement: Runtime lifecycle SHALL distinguish recoverable and terminal states

Core SHALL 产生模型 Attempt、重试、取消、超时、断开、完成和失败的运行事实；Protocol SHALL 保持这些事实的身份、顺序和安全数据；Application SHALL 只把最终 terminal settled 作为一次运行的终结信号。一次运行的 canonical 事件顺序 SHALL 为 `session.started`、`run.started`、工具生命周期事件、`run.completed`/`run.failed`/`run.cancelled`/`run.timeout` 和 `session.completed`。模型流 EOF、超时和取消 SHALL 触发对应终态，并释放活动执行记录。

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

### Requirement: Thinking heartbeat SHALL settle before run terminal events

运行时 MUST 在发布运行终态事件前停止 thinking heartbeat；停止操作 MUST 清理 interval、阻止新的 heartbeat，并等待已开始的 publish 完成。Heartbeat publish 失败不得产生未处理 Promise rejection。

#### Scenario: Heartbeat is stopped during normal completion
- **WHEN** 模型步骤结束并进入运行终态
- **THEN** 已开始的 thinking publish 完成后才发布终态事件
- **AND** terminal 事件之后不得出现 `assistant.thinking`

#### Scenario: Heartbeat publish fails while stopping
- **WHEN** in-flight thinking publish 失败且运行同时进入终态
- **THEN** stop 操作仍然完成且不产生未处理 Promise rejection
- **AND** 运行仍按原有逻辑发布终态

### Requirement: Continue SHALL reuse the existing conversation context

Protocol SHALL 提供从最后一个可继续上下文启动新 Attempt 的操作；该操作 SHALL 不隐式追加重复的用户 Prompt，并 SHALL 受 Session 并发占用和请求幂等约束保护。

#### Scenario: Continue a failed model run

- **WHEN** 用户对一个已失败但仍有可继续上下文的 Session 发起 continue
- **THEN** Core SHALL 从既有消息历史继续调用模型，并发布新的 runID 或 attempt 身份

#### Scenario: Duplicate continue request

- **WHEN** 同一请求身份的 continue 被提交多次
- **THEN** Server SHALL 返回同一受理结果或当前运行冲突，不得创建两个并发运行

#### Scenario: Continue has no answerable context

- **WHEN** Session 历史末尾没有 user 或 tool result 等可继续消息
- **THEN** Core SHALL 返回稳定的不可继续错误，并不得调用模型或工具

### Requirement: Application SHALL map lifecycle failures to stable public errors

Server SHALL 将请求校验、Session 冲突、不可继续、模型上游失败、运行 timeout、用户 cancel、Session disconnect 和 transport 终态映射为稳定 errorCode、HTTP 状态和 traceId；原始异常和凭据 SHALL 不出现在公共响应中。重复 cancel SHALL 返回幂等结果或稳定的已结束状态。

#### Scenario: Concurrent prompt or continue

- **WHEN** Session 已有活动运行时再次提交 Prompt 或 continue
- **THEN** Server SHALL 返回冲突错误，并不得启动第二个模型或工具执行链

#### Scenario: Public upstream failure

- **WHEN** 自动重试耗尽并进入最终模型失败
- **THEN** Client SHALL 能通过事件获得安全错误摘要和 traceId，并能选择继续或重新提交

#### Scenario: Cancelled run has stable public error

- **WHEN** 用户取消正在运行的 Session
- **THEN** Client SHALL 能通过事件和响应识别 `NEXUM_RUN_CANCELLED`，不得被映射为普通 transport failure

### Requirement: Tool execution SHALL have an observable terminal outcome

运行时 SHALL 为工具执行发布开始、完成、失败、超时和取消中的可观察状态；工具超时 SHALL 作为带有 `timeout` 状态的工具结果追加到当前模型上下文并允许 Coding Loop 进入下一模型步骤，工具未能正常退出时，运行 SHALL 仍在有限时间内进入 failed 或 cancelled 终态。工具生命周期事件 SHALL 按工具调用顺序稳定重放。

#### Scenario: Tool timeout is recoverable

- **WHEN** 工具执行超过其工具级截止时间且父运行未被取消
- **THEN** Protocol SHALL 发布一次工具超时结果
- **AND** Coding Loop SHALL 将安全的超时摘要交给下一模型步骤，而不是直接终止父 Loop

#### Scenario: Tool timeout settles the run

- **WHEN** 工具执行超过截止时间
- **THEN** Protocol SHALL 发布工具超时结果并最终发布一次 `run.timeout` 或稳定的 failed 终态事件

#### Scenario: Tool cancellation settles the run

- **WHEN** 用户取消正在执行的工具
- **THEN** Protocol SHALL 发布工具取消结果并最终发布一次 cancelled 的终态事件

#### Scenario: Cleanup itself exceeds its deadline

- **WHEN** 工具进程无法在优雅终止期限内退出
- **THEN** 运行时 SHALL 执行硬清理并发布稳定的清理失败摘要，不得把 Session 永久留在 running

#### Scenario: Overall timeout is resumable

- **WHEN** run 超过显式配置的整体截止时间
- **THEN** Protocol SHALL 发布 `run.timeout` 和 `NEXUM_RUN_TIMEOUT`
- **AND** Session SHALL 保留可继续的 canonical 上下文
- **AND** Application SHALL 不因该 timeout 自动取消仍在运行的子代理

### Requirement: Run lifecycle events SHALL carry task timing metadata

一次用户任务的生命周期事件 SHALL 保持同一任务标识，并在开始事件与完成、失败、取消或超时终态事件中提供可安全校准端到端耗时的时间摘要；内部模型步骤不得产生新的用户任务计时边界。

#### Scenario: Start and terminal events share task timing

- **WHEN** 一次任务发布开始事件并最终发布终态事件
- **THEN** 两类事件关联同一任务标识
- **AND** 终态事件的耗时等于服务端任务开始时间到终态时间的非负差值

#### Scenario: Timeout retains timing summary

- **WHEN** 任务因整体超时进入 timeout 终态
- **THEN** timeout 事件仍携带可安全读取的最终耗时
- **AND** timeout 不被错误地转换为普通完成状态

### Requirement: Lifecycle timing settlement SHALL be idempotent

运行时 SHALL 对同一任务只结算一次最终耗时；重复的完成、失败、取消或重连重放事件不得重新开始计时、覆盖已结算时间或产生第二个终态。

#### Scenario: Duplicate terminal delivery

- **WHEN** 同一任务的终态事件被重复交付
- **THEN** 客户端和持久化状态保持第一次有效终态的耗时
- **AND** 不产生第二个可见完成状态或第二个计时器

### Requirement: 首增量恢复事件 SHALL 保持有序且只结算一次

首增量超时恢复 SHALL 发布可关联的模型超时、压缩、重试和终态事件；同一执行 SHALL 最多产生一次强制压缩恢复和一次最终 settled 结算。

#### Scenario: 首增量超时后压缩重试
- **WHEN** 首次模型请求没有首个有效增量并触发恢复
- **THEN** 事件顺序 SHALL 先包含模型首增量超时，再包含 `context.compaction.started`、`context.compaction.completed` 和新的 `model.attempt`
- **AND** 成功后 SHALL 只产生一次 `run.settled` completed 结算

#### Scenario: 恢复最终失败
- **WHEN** 强制压缩后的模型请求再次首增量超时
- **THEN** Runtime SHALL 发布稳定的 timeout 终态
- **AND** SHALL 只产生一次 `run.settled` failed 结算

### Requirement: ChatSurface SHALL reconcile terminal Session state

ChatSurface 在运行、重试、等待交互或恢复期间 SHALL 定期读取权威 Session state；如果 SSE 没有送达终态事件但 Session 已进入 completed、failed 或 cancelled，客户端 SHALL 复用 snapshot recovery 收口 UI，且 SHALL 在离开活动状态、页面卸载或页面隐藏时停止对账。

#### Scenario: SSE 丢失终态事件
- **WHEN** 后端 Session 已经进入 terminal status，但 ChatSurface 没有收到对应的终态 SSE
- **THEN** ChatSurface SHALL 在下一次状态对账中恢复历史和状态并停止显示“正在思考”
- **AND** SHALL 不得重复发送 Prompt 或启动新的模型调用

### Requirement: Run terminal events SHALL carry the complete safe error

`run.failed`、`session.failed`、`run.timeout`、`run.cancelled` 和 `run.settled` SHALL 携带一致的错误码和结构化错误类型；终态事件不得只提供无法区分根因的通用消息。

#### Scenario: Tool failure reaches the terminal event
- **WHEN** 工具执行因权限、进程退出或超时失败并导致运行终止
- **THEN** 终态包含对应 Tool 错误码、错误类型、可恢复性和链路标识

#### Scenario: Timeout remains distinct
- **WHEN** 运行达到整体截止时间
- **THEN** 终态仍为 `NEXUM_RUN_TIMEOUT` 和 `type=timeout`，不得被归类为 `NEXUM_INTERNAL_ERROR`

### Requirement: Retry and recovery events SHALL not overwrite the root failure

重试和恢复过程 SHALL 记录当前阶段错误；当恢复失败时，最终事件 SHALL 同时保留原始失败和恢复失败的安全摘要。

#### Scenario: Recovery fails after model network error
- **WHEN** 首次运行因模型网络错误失败且目标模式恢复再次失败
- **THEN** 最终终态同时包含原始模型网络错误和恢复阶段错误，并明确恢复已耗尽或失败
