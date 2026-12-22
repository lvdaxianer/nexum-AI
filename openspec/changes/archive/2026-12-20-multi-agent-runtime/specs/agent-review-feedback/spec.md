# Spec Delta

## Purpose

为 Nexum 提供可追踪的 Diff 行级 Review 闭环，使用户评论能够以结构化事实回传给 Agent，并在代码更新后保持准确映射或明确失效。

## ADDED Requirements

### Requirement: Review feedback SHALL identify the reviewed diff

每条行级反馈 SHALL 包含文件、base/head revision、行区间、side、正文和稳定 feedback ID；反馈进入 Agent 时不得只依赖自然语言中的行号。

#### Scenario: Create a line comment
- **WHEN** 用户在具体 diff 行提交评论
- **THEN** Runtime 保存结构化 feedback，并绑定目标 Session 或 Task

#### Scenario: Reject an unbound comment
- **WHEN** 评论缺少文件或 base/head revision
- **THEN** Runtime 返回稳定 invalid-feedback 错误，不发送给 Agent

### Requirement: Review feedback SHALL be delivered through Session messaging

结构化反馈 SHALL 通过 Session Inbox 或 prompt admission 投递给绑定 Agent，并保留 feedback ID、任务关联和幂等键。

#### Scenario: Agent receives review feedback
- **WHEN** 绑定 Agent 到达安全消费边界
- **THEN** Agent 收到包含文件、行区间、diff 侧和评论正文的结构化输入

#### Scenario: Duplicate feedback delivery
- **WHEN** 相同 feedback ID 被重复投递
- **THEN** Agent 只处理一次，不生成重复 prompt 或重复任务

### Requirement: Line mappings SHALL be recomputed after code changes

代码 revision 变化后，Runtime SHALL 基于新旧 diff 文本和上下文重新计算行映射；不可靠的映射 SHALL 标记为 stale 或 ambiguous，不得静默指向另一行。

#### Scenario: Comment remains mapped
- **WHEN** 评论上下文在新 revision 中唯一匹配
- **THEN** 反馈保留 active 状态并更新到新行区间

#### Scenario: Comment is deleted or ambiguous
- **WHEN** 原评论行被删除或存在多个候选匹配
- **THEN** 反馈标记 stale/ambiguous，并保留原始位置和 revision

### Requirement: Review results SHALL be visible in Agent and surface events

反馈投递、映射变化、Agent 回复和解决状态 SHALL 产生带有关联 ID 的事件，ChatSurface 可据此展示完整闭环。

#### Scenario: Agent resolves a comment
- **WHEN** Agent 修改代码并报告对应 feedback ID 已处理
- **THEN** Runtime 发布可关联的 review resolved 事件和新的 head revision
