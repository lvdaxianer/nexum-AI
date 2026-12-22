# Design

## Context

当前 `NexumOrchestrationExecutor` 已经有计划快照、delegation 状态和启动恢复，但父 `CodingLoop` 的 `completed` 仍可能被上层展示为整个目标完成；子代理观察主要依赖进程内 Promise，结算证据也主要是 child 返回的摘要。这个边界无法覆盖父回合提前结束、回执丢失、重复回调、进程重启和取消未收敛。

本设计把编排状态提升为独立的 Runtime 监督聚合。现有 Session、MessageStore、ExecutionJournal、SubagentCoordinator 和 workspace 生命周期继续作为执行基础；新的监督层只负责任务身份、结算屏障、唤醒投递和恢复调度。

## Goals / Non-Goals

**Goals:**

- 让 Run 的终态由持久化 barrier 决定，而不是由一次模型回合决定。
- 让 30 个真实复杂 Task 在最多 8 个并发下可持续调度、结算、唤醒和恢复。
- 让重复消息、旧尝试、进程重启、丢失回执和取消失败都拥有确定的状态转移。
- 保持现有单个 `subagent` / `subagent_fork` 调用兼容，并让编排计划继续通过结构化协议进入 Runtime。

**Non-Goals:**

- 本次不实现跨机器集群所有权或分布式锁；本地 Runtime 仍是唯一执行所有者。
- 本次不自动合并子代理 workspace；workspace 集成继续走显式生命周期动作。
- 本次不把模型生成的验收意见当成代码测试或外部系统验证；这里只建立证据引用和 Runtime barrier。

## Decisions

### 1. 用 Run、Task、Dispatch、Outbox 四类持久化记录分离事实

`Run` 记录总体目标和 barrier 状态；`Task` 记录计划中的一个可验收工作项；`Dispatch` 记录 Task 的一次执行尝试和 fencing epoch；`Outbox` 记录必须投递给父 Session 的恢复事件。现有 delegation 作为兼容的计划输入，执行时映射到 Task。

选择这种分层而不是继续扩展一个 delegation 快照，是因为重试、旧回调和父唤醒分别具有不同的幂等边界。把它们合并会无法判断“同一个任务的新尝试”和“旧尝试的迟到消息”。

### 2. 使用条件更新保护状态转移

所有结算、取消、恢复和完成屏障检查都通过当前版本或 execution epoch 条件更新；重复事件返回已有事实，旧 epoch 返回 stale。内存 Map 只做缓存，持久化记录是恢复和终态判断的唯一来源。

选择 CAS/版本保护而不是进程内串行 Promise，是因为 Promise 在重启后消失，且页面刷新不应改变任务事实。

### 3. `worker_done` 是输入信号，Runtime 是结算权威

子代理报告可以帮助快速结算，但必须绑定当前 Dispatch identity，并结合 child Session 的终态、结果快照和验收证据。没有有效证据时进入 verifying 或 recovery，不直接进入 succeeded。

这样既保留模型主动报告的低延迟，也不会把模型是否执行了最后一条命令作为唯一可靠性来源。

### 4. 父 Session 使用可恢复的唤醒 Outbox

子任务状态改变后先写入幂等 `parent.resume_required` 事件，再尝试调用 `SessionExecution.wake`。投递成功只改变 Outbox 状态，不改变 Run barrier；父继续运行时重新读取 Run 快照并决定是否继续调度。

这使“父当前回合结束”和“目标持续推进”可以同时成立，也避免直接依赖 observer Promise。

### 5. Watchdog 采用租约与有限恢复

Dispatch 保存 `leaseExpiresAt` 和最近活动时间。后台恢复扫描只处理过期或明确退出的 Dispatch：能继续观察则复用原 child；能证明无结果退出则创建新的 attempt；超过上限则记录稳定失败并让 Run 进入 failed 或 blocked。不会无限重试。

### 6. 取消是两阶段收敛

取消先写 `cancelling` 和取消请求，再向 child 传播。每个 Dispatch 必须记录 stopped、cancelled、lost 或无法确认；只有没有活动 Dispatch 时 Run 才能变为 cancelled。这样 UI 的取消状态与实际进程状态一致。

## Risks / Trade-offs

- [Risk] 新增持久化字段和状态会增加恢复复杂度 → 通过状态转移表、幂等事件和故障注入测试覆盖每条恢复路径。
- [Risk] Runtime 在父回合结束后仍需占用恢复调度能力 → 使用有界并发、租约和退避，避免等待任务占满执行槽位。
- [Risk] child 已结束但证据不足时可能停在 verifying → 暴露明确 recovery 状态和下一动作，禁止伪造成功。
- [Risk] 旧计划缺少新字段 → 读取时按兼容默认值补齐，首次状态变更时持久化新快照，不修改已有公开输入协议。

## Migration Plan

1. 先增加领域状态、存储端口和 barrier 单测，不改变现有执行入口。
2. 将现有 orchestration store 适配为保存 Run/Task/Dispatch/Outbox 快照，并为旧记录提供读取兼容。
3. 接入父 Session 终态投影和恢复扫描；旧计划在没有活动 child 时可直接重建为 completed，仍有活动 child 时进入 waiting_children。
4. 增加取消、重启、重复结算和 30 Task 浏览器验证。
5. 如发现新监督器问题，可关闭自动 barrier 继续使用旧结构化计划执行；持久化记录保留用于诊断和恢复。

