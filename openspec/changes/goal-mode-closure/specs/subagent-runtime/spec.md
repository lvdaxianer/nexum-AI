# Spec Delta

## MODIFIED Requirements

### Requirement: Subagent settlement SHALL notify the parent Session automatically

当子代理进入 completed、failed、cancelled、timeout 或 inactive 终态时，Runtime SHALL 先将安全终态摘要和结果引用持久化为父 Session 的幂等 runtime 通知。父 Session 正在运行时通知 SHALL 保留为 pending continuation，并在父运行安全边界后按父 Session 串行排空全部可用 continuation；父 Session 因 timeout 或其他 failure/cancelled 终止时，通知 SHALL 可恢复但不得启动并发父运行。

#### Scenario: Running parent receives a completed child result

- **WHEN** 子代理完成且父 Agent 正在执行一个 step
- **THEN** Runtime SHALL 先持久化 settlement 通知
- **AND** 父 Agent 当前 step 不得被并发的第二个父运行打断
- **AND** 父运行到达安全边界后 SHALL 串行处理全部已持久化结算，并对每条结算最多启动一次 continuation

#### Scenario: Concurrent children do not strand settlements

- **WHEN** 同一父 Session 的多个子代理在相近时间进入终态
- **THEN** 每条幂等 settlement SHALL 最终进入 delivered、blocked 或 caller-visible retryable 状态
- **AND** 任意一条 continuation 的完成不得使其余结算永久停留在 pending

#### Scenario: Parent failure blocks continuation

- **WHEN** settlement 已投递但父 Session 随后进入 failed
- **THEN** Runtime SHALL 将 continuation 标记为 blocked
- **AND** SHALL 不启动新的父运行
