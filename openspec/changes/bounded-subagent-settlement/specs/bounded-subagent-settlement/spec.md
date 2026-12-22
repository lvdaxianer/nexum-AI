# Spec Delta

## Purpose

为长时、多轮并发子代理任务提供不会随结算次数无限膨胀的父 Session 通知，同时保留完整结果的可追溯性和恢复能力。

## ADDED Requirements

### Requirement: Parent settlement projection SHALL be bounded

父 Session 的运行时结算上下文 SHALL 使用有界聚合投影；投影 SHALL 包含可核对的状态计数和有限结果引用，但 MUST NOT 复制子代理完整摘要或事件流。

#### Scenario: Many long child results keep parent context bounded
- **WHEN** 父 Session 接收多个包含长文本摘要的子代理终态
- **THEN** 父 Session 的模型可见结算投影大小保持在固定上限内
- **AND** 每个子代理的完整结果仍可通过稳定结果引用读取

#### Scenario: Parent can resume from compact settlement
- **WHEN** 子代理结算期间父 Session 已结束当前执行
- **THEN** Runtime SHALL 根据聚合投影唤醒父 Session
- **AND** 父 Session SHALL 能看到已完成、失败、取消和进行中的计数

### Requirement: Settlement projection SHALL be idempotently replaceable

Runtime SHALL 按父 Session 和稳定来源标识原子更新结算投影；重复通知 MUST NOT 产生重复投影或覆盖父 Session 的其他消息。

#### Scenario: Duplicate settlement does not duplicate parent history
- **WHEN** 同一子代理结算被重复投递或 Runtime 重启后重放
- **THEN** 父 Session 历史中 SHALL 只有一条对应的聚合结算投影

#### Scenario: Concurrent settlements preserve all counts
- **WHEN** 多个子代理同时完成并更新同一父 Session
- **THEN** 最终投影 SHALL 反映所有已持久化子代理终态
- **AND** 父 Session 的其他 canonical 消息 SHALL 保持不变
