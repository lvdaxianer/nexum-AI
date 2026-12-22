# Spec Delta

## ADDED Requirements

### Requirement: Prompt admission SHALL expose a stable lifecycle identity

服务 SHALL 为每次被接受的 Prompt 分配稳定 `promptID`，并在 admission、queue、delivery、terminal 事件和响应中保持该标识一致。

#### Scenario: Accepted prompt has one identity
- **WHEN** Session 接受一条新的 Prompt
- **THEN** 响应和后续事件包含同一个 `promptID`
- **AND** 重复使用同一幂等键不得创建第二个 Prompt

### Requirement: Session SHALL queue prompts without concurrent delivery

Session SHALL 按明确的队列顺序保存未交付 Prompt，并 SHALL 保证同一 Session 同时最多交付一条 Prompt。

#### Scenario: Prompt waits behind an active delivery
- **WHEN** Session 正在执行一条 Prompt 且另一条 Prompt 被接受
- **THEN** 新 Prompt 进入 queued 状态
- **AND** 在前一条 Prompt 结束或到达允许转向的安全边界前不得交付

### Requirement: Prompt SHALL support safe steering and cancellation

服务 SHALL 支持对未交付 Prompt 的取消和转向；转向 SHALL 只在不会破坏当前工具执行一致性的安全边界生效。

#### Scenario: Cancel a queued prompt
- **WHEN** 调用方取消 queued Prompt
- **THEN** 该 Prompt 进入 cancelled 终态
- **AND** 不会启动模型或工具执行

#### Scenario: Steer before the next model request
- **WHEN** 调用方在下一次模型请求开始前转向 Prompt
- **THEN** Runtime 按队列语义交付转向后的输入
- **AND** 不创建第二个并发 Session execution

#### Scenario: Tool execution is not corrupted by steering
- **WHEN** 当前工具仍在执行且调用方请求 steer
- **THEN** Runtime 等待工具安全结束或按显式 cancel 语义中止
- **AND** 不伪造工具完成结果

### Requirement: Prompt lifecycle SHALL be observable and replayable

Runtime SHALL 发布 submitted、queued、steered、cancelled、delivered 和 terminal Prompt 事实，并 SHALL 允许客户端按 Session 游标恢复这些状态。

#### Scenario: Client reconnects during a queued prompt
- **WHEN** 客户端断线后使用事件游标重新连接
- **THEN** 客户端可以恢复 Prompt 当前状态
- **AND** 不会重复交付已完成 Prompt
