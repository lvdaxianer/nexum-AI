# Spec Delta

## ADDED Requirements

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
