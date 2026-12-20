# Spec Delta

## Purpose

为 Nexum 提供可审计、可幂等的外部事件触发能力，使 GitHub/Webhook 等状态变化能够安全进入 Session Inbox，并只唤醒明确声明支持 reactive wakeup 的 Agent。

## ADDED Requirements

### Requirement: External events SHALL distinguish actions from state changes

事件接入 SHALL 区分 actor action 和 state change，并保留事件类型、来源、subject、actor、delivery ID 和发生时间。

#### Scenario: Filter an actor action
- **WHEN** 规则配置了 `from` 过滤且事件 actor 不匹配
- **THEN** 事件不得触发 Session，但可保留安全审计摘要

#### Scenario: Match a state change
- **WHEN** `ci_passed` 或 `pr_conflicted` 等状态事件匹配 subject 规则
- **THEN** Application 创建一次可追踪的触发投递

### Requirement: Webhook delivery SHALL be idempotent

每个外部 delivery SHALL 使用稳定 delivery ID 作为幂等键；相同 delivery 的重放不得重复写入 Inbox、启动 Session 或创建 Task。

#### Scenario: Replay the same webhook
- **WHEN** Webhook endpoint 收到已处理的 delivery ID
- **THEN** 返回原处理结果，并且不创建新的运行或消息

#### Scenario: Missing subject for a state event
- **WHEN** state change 没有足够 subject 信息定位目标
- **THEN** Runtime 拒绝自动触发并返回稳定的 invalid-subject 错误

### Requirement: Reactive wakeup SHALL require an explicit capability

Runtime SHALL 只有在 Agent Descriptor 明确声明支持 reactive wakeup 且当前 Session 策略允许时，才可在外部事件完成后自动启动下一轮；其他 Agent 只能收到待处理事实。

#### Scenario: Supported Agent wakes
- **WHEN** 事件匹配且目标 Agent 声明支持 reactive wakeup
- **THEN** Runtime 将 delivery 写入 Inbox，并在安全边界最多启动一次 continuation

#### Scenario: Unsupported Agent does not auto-run
- **WHEN** 事件匹配但目标 Agent 不支持 reactive wakeup
- **THEN** Runtime 保留 Inbox 消息，但不自动执行下一轮

### Requirement: Trigger failures SHALL be recoverable

触发规则执行失败、Session 不可用或 Adapter 启动失败 SHALL 保留原 delivery、错误分类和重试状态，不得丢弃外部事件。

#### Scenario: Target session is unavailable
- **WHEN** 触发目标 Session 不存在或已关闭
- **THEN** delivery 进入可恢复失败状态，并不创建隐式 Session
