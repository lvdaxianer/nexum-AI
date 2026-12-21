# Spec Delta

## MODIFIED Requirements

### Requirement: Subagent settlement SHALL notify the parent Session automatically

当子代理进入 completed、failed、cancelled、timeout 或 inactive 终态时，Runtime SHALL 先将安全终态摘要和结果引用持久化为父 Session 的幂等 runtime 通知。父 Session 正在运行时通知 SHALL 保留为 pending continuation，并在父运行安全边界后最多启动一次 continuation；父 Session 因 timeout 或其他 failure/cancelled 终止时，通知 SHALL 可恢复但不得启动并发父运行。父 Session 的模型可见通知 SHALL 是固定上限的聚合结算投影，完整子代理结果 SHALL 留在子 Session 和持久化结果目录中。

#### Scenario: Running parent receives a completed child result

- **WHEN** 子代理完成且父 Agent 正在执行一个 step
- **THEN** Runtime SHALL 先持久化 settlement 通知
- **AND** 父 Agent 当前 step 不得被并发的第二个父运行打断
- **AND** 父运行到达安全边界后 SHALL 最多启动一次 continuation

#### Scenario: Parent failure blocks continuation

- **WHEN** settlement 已投递但父 Session 随后进入 failed
- **THEN** Runtime SHALL 将 continuation 标记为 blocked
- **AND** SHALL 不启动新的父运行

#### Scenario: Long settlements do not grow the parent model context without bound

- **WHEN** 多轮任务中持续产生包含长摘要的子代理终态
- **THEN** 父 Session SHALL 只接收有界聚合投影，而不是逐条复制完整摘要
- **AND** 每个子代理结果 SHALL 仍可通过其稳定结果引用读取
