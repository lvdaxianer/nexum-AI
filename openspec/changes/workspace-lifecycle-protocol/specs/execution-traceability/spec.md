# Spec Delta

## MODIFIED Requirements

### Requirement: Execution events SHALL preserve correlation context

每个由一次 Agent run 产生的 session、run、tool、work item、mission、attempt 和 workspace 事件 SHALL 保留 requestId、traceId、sessionId 以及可选 workflowId；同一请求链路中的这些字段不得被替换或串到另一 Session。

#### Scenario: Correlation IDs remain consistent
- **WHEN** 一个请求启动 run 并产生 session、run、tool 和 workspace 生命周期事件
- **THEN** 所有事件中的 requestId、traceId、sessionId、workspaceID、attemptID 和 workflowId（如有）与请求上下文一致

#### Scenario: Parent and child workspace events are distinguishable
- **WHEN** 父 Session 启动 child Session 并创建 workspace
- **THEN** 事件同时保留 parentSessionID、childSessionID、missionID、attemptID 和 workspaceID，并且不会把 child 事件伪装成 parent Session 的执行事件
