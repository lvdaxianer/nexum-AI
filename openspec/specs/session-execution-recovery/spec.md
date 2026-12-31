# session-execution-recovery Specification

## Purpose
为 Nexum 提供可恢复且可审计的 Session execution claim，使进程重启后能够安全识别未完成运行、限制恢复尝试并保持同一 Session 的幂等执行语义。

## Requirements

### Requirement: Persist an execution claim

Nexum SHALL persist one active execution claim per Session with a stable execution ID, execution mode, lifecycle status, attempt count, and caller-safe timestamps.

#### Scenario: Prompt admission creates one claim

- **GIVEN** an idle Session accepts a Prompt
- **WHEN** admission completes
- **THEN** Nexum persists one running claim before model execution starts
- **AND** repeated admission for the same Session is rejected without creating a second active claim

#### Scenario: Claim completion is terminal

- **GIVEN** a running claim is executing
- **WHEN** the run completes, fails, or is cancelled by the user
- **THEN** Nexum records the matching terminal status and updated timestamp
- **AND** the Session no longer appears locally busy after the terminal event is durable

### Requirement: Recover interrupted execution safely

Nexum SHALL recover only interrupted claims whose canonical Session history can continue, and SHALL use a bounded durable attempt count for every recovery admission.

#### Scenario: Restart recovers a continuable claim

- **GIVEN** a running claim remains after process termination and the Session history ends with a user or tool message
- **WHEN** the next Runtime starts with the same persistence data
- **THEN** Nexum creates one recovery attempt and resumes the existing Session context
- **AND** it does not append a duplicate user message

#### Scenario: Restart leaves non-continuable work idle

- **GIVEN** a running claim remains after process termination but canonical history has no continuable user or tool message
- **WHEN** the next Runtime starts
- **THEN** Nexum marks the claim recoverable-but-idle with a caller-safe diagnostic
- **AND** it does not invoke the model automatically

#### Scenario: Recovery attempt budget is bounded

- **GIVEN** a claim has reached the configured recovery attempt limit
- **WHEN** Runtime startup scans claims
- **THEN** Nexum stops automatic recovery and exposes a stable exhausted status
- **AND** the Session remains available for explicit user action

### Requirement: Separate local claims from cluster ownership

The execution claim SHALL describe a process-local recovery marker only and MUST NOT promise distributed locking, fencing, or exactly-once execution.

#### Scenario: Two processes do not claim ownership through the record

- **GIVEN** two Runtime processes read the same persisted claim
- **WHEN** either process evaluates recovery eligibility
- **THEN** the record does not authorize cross-process ownership or fencing
- **AND** the public status identifies the claim as local recovery state

### Requirement: Expose safe recovery status

Nexum SHALL expose execution/recovery status with stable IDs, state, attempt count, and safe timestamps while excluding internal locks, filesystem paths, credentials, and raw exception details.

#### Scenario: Client reads recovery status

- **GIVEN** a caller requests recovery status for a known Session
- **WHEN** the Session has an active or interrupted claim
- **THEN** the response includes the execution ID, state, attempts, and recovery eligibility
- **AND** it does not include the claim file path or sensitive runtime data

### Requirement: Recovery SHALL preserve the original task start time

恢复中的执行声明 SHALL 保留原用户任务的开始时间，并将恢复尝试视为同一端到端任务的一部分；恢复过程不得让客户端看到计时归零或产生新的用户任务。

#### Scenario: Resume an interrupted task

- **WHEN** Runtime 从运行中的持久化执行声明恢复任务
- **THEN** 恢复后的任务状态包含原任务开始时间
- **AND** 终态耗时覆盖初次执行和恢复等待的完整时间范围

#### Scenario: Exhaust recovery attempts

- **WHEN** 任务达到恢复尝试上限并进入 recovery-exhausted
- **THEN** 系统保留原任务的开始时间和安全终态信息
- **AND** 不创建新的自动任务计时

### Requirement: Runtime SHALL persist irreducible execution facts

Runtime SHALL 持久化 Prompt admission、execution claim、step boundary、tool outcome、permission outcome、compaction 和 terminal settlement 等不可由其他状态推导的事实。

#### Scenario: Step facts survive process termination
- **WHEN** 进程在一个 step 中止后重启
- **THEN** journal 保留该 step 已提交的最后事实
- **AND** 不把未提交的流式增量当作已完成工作

### Requirement: Journal SHALL use a versioned replay contract

Durable execution journal SHALL 带有版本信息，并 SHALL 支持按版本读取、校验和迁移；未知或损坏记录 SHALL 产生稳定 caller-safe 错误。

#### Scenario: Older journal is restored
- **WHEN** Runtime 读取旧版本 journal
- **THEN** 系统按兼容迁移规则恢复可用事实
- **AND** 不改变已有 execution ID

#### Scenario: Corrupt journal is rejected safely
- **WHEN** journal 包含无法校验的记录
- **THEN** Runtime 返回稳定存储错误
- **AND** 不把部分 journal 当作完整执行状态继续运行

### Requirement: Recovery SHALL resume from a durable safe boundary

恢复 SHALL 以最近一个已持久化的安全边界为基础，并 SHALL 保持原 execution identity、尝试预算和 Session 幂等语义。

#### Scenario: Recovery resumes an interrupted execution
- **WHEN** 进程重启后存在 running claim 和可继续历史
- **THEN** Runtime 使用原 execution ID 创建受限 recovery attempt
- **AND** 不重复追加已经交付的用户 Prompt

### Requirement: Journal SHALL provide an execution timeline

Runtime SHALL 支持按 Session 和 execution 查询有序事实时间线，且输出不得包含凭据、内部路径或原始敏感异常。

#### Scenario: Operator inspects a failed run
- **WHEN** 调用方读取失败 execution 的 timeline
- **THEN** 响应包含安全的阶段、工具、权限和终态摘要
- **AND** 不暴露内部存储路径或 secret

### Requirement: Recovery attempts SHALL preserve failure lineage

自动恢复 SHALL 为每次尝试记录稳定的恢复阶段和错误类型；恢复失败不得覆盖触发恢复的原始错误，最终状态 SHALL 能区分 primary error、recovery error 和 recovery exhausted。

#### Scenario: Recovery starts after a recoverable failure
- **WHEN** 运行因可恢复的模型网络错误进入目标模式恢复
- **THEN** 恢复事件关联原 execution ID，并保留原始 `NEXUM_MODEL_NETWORK_ERROR`

#### Scenario: Recovery budget is exhausted
- **WHEN** 自动恢复达到最大尝试次数
- **THEN** Session 暴露稳定的恢复耗尽错误，保留最后一次恢复错误和最初失败错误，并等待显式用户操作

### Requirement: Recovery failures SHALL be caller-safe and actionable

恢复状态 SHALL 暴露错误码、错误类型、尝试次数、是否还能继续和安全 Trace ID，但 MUST NOT 暴露原始异常堆栈或内部执行锁信息。

#### Scenario: Recovery error is shown to the caller
- **WHEN** 目标模式恢复阶段在模型调用前发生内部异常
- **THEN** Caller 能看到 `NEXUM_INTERNAL_ERROR` 及其恢复阶段和 Trace ID，而不是只有“Coding Loop 执行失败”
