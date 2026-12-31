# Design

## Context

见 `proposal.md`。当前 Runtime 已经持久化 `NexumOrchestrationExecution`，其中包含结构化计划、任务定义和 delegation 状态；Server 目前只把它压缩为 `NexumOrchestrationState` 的聚合摘要。ChatSurface 已经具备 Session 快照加载、SSE 游标去重和事件窗口过期恢复能力，因此本变更扩展现有链路，不新增独立任务服务或定时轮询。

## Goals / Non-Goals

**Goals:**

- 将编排任务转换成前端可直接渲染的安全、稳定、可恢复快照。
- 让任务状态变化通过父 Session 的事件流实时到达 ChatSurface。
- 默认收起任务入口，展开后显示整体进度、任务状态、依赖和当前活动。
- 在重复事件、断线、游标过期和 Session 切换时保持进度一致。

**Non-Goals:**

- 不让用户手动勾选、编辑、删除或推进任务。
- 不把自然语言计划消息当作任务状态来源。
- 不实现跨 Session、跨项目的长期任务看板。
- 不把子 Session 的完整聊天记录复制到任务面板。

## Decisions

### 1. 使用 Session state 快照作为权威读取模型

在 Protocol 中增加任务进度数据类型，并将它作为可选字段挂到 `NexumSessionState`。Server 从 `orchestrationExecutor.list(sessionID)` 读取现有持久化执行快照，按任务 ID 聚合 delegation 状态后返回公开投影。这样首次加载和游标恢复不依赖事件窗口，也不暴露计划中的内部工具输入、workspace 路径或完整 evidence。

任务状态聚合规则固定为：

- 所有关联 delegation 完成时为 `completed`。
- 任一不可重试失败或取消时为 `failed` 或 `cancelled`。
- 依赖尚未完成但未失败时为 `queued`。
- 任一关联 delegation 运行时为 `running`。
- 依赖失败导致无法调度时为 `blocked`。
- 没有关联 delegation 且计划尚未调度时为 `queued`。

如果一个任务关联多个 delegation，优先级为终态失败/取消 > running > completed > blocked > queued；聚合完成数按任务 ID 计数，不按 delegation 计数。

### 2. 使用显式的父 Session 进度事件，而不是让前端监听子 Session

给 Application 编排执行器增加可选 `EventSink`，在计划接收、delegation 开始、worker 结算、计划终态和恢复重建后发布 `orchestration.task.updated` 事件。事件只携带计划 ID、任务 ID、公开任务状态、活动摘要和执行关联；Execution Journal 继续保存完整生命周期事实。

选择父 Session 事件的原因是：父 ChatSurface 已经拥有连接和游标，任务进度不应要求为每个 child 再建立 SSE；显式任务事件也比根据 `subagent.*`、`run.phase` 和聊天文本猜测可靠。事件与快照都使用同一个 Session 游标体系，客户端按 `eventID` 和 `sequence` 去重。

### 3. 当前活动采用安全的阶段摘要

任务快照的 `activity` 只使用有限枚举或短文本摘要，例如“准备中”“运行工具”“等待子任务”“等待问题回答”。不透传完整 prompt、工具参数、workspace 绝对路径或模型原始输出。当前活动只影响显示，不得覆盖任务的权威终态。

### 4. ChatSurface 只维护一个任务投影并从事件更新

ChatSurface 在 `loadState` 结果中初始化任务投影；收到 `orchestration.task.updated` 时仅更新相同 `planID/taskID` 的任务，并重新计算计数。任务 Icon 使用完成数/总数，展开面板使用状态图标和当前活动；没有任务时不渲染入口。

面板状态与聊天历史分离，Session 切换时跟随现有生命周期令牌清理；事件断线和 `410` 走现有 `onGap` 快照恢复，不创建第二份任务。面板默认收起状态属于当前组件生命周期的 UI 状态，不写入 Runtime 持久化数据。

### 5. 使用现有样式和响应式容器约束

新增面板使用 ChatSurface 已有的 semantic 状态 token 和按钮样式，Icon 采用可访问的 button，提供 `aria-expanded`、`aria-controls` 和 `aria-live` 的进度摘要。宽容器将面板固定在聊天内容的右下角，窄容器使用不产生横向溢出的全宽浮层；面板内部列表独立滚动但不阻塞输入框。

## Risks / Trade-offs

- [任务与 delegation 不是一一对应] → 在 Server 聚合层按任务 ID 计算优先级和计数，并为多 delegation 添加单元测试。
- [事件发布失败导致面板暂时落后] → 事件只用于增量刷新，Session state 快照始终是权威恢复路径；不因 UI 事件失败改变 Runtime 结果。
- [旧 Client/Server 组合缺少任务字段] → 所有新字段和新事件按可选/未知事件兼容处理，旧客户端继续使用现有聊天状态。
- [面板活动摘要可能过于粗略] → 只承诺当前阶段和等待原因，不承诺工具级完整日志；详细过程继续留在聊天和子 Session 视图。
- [高频 progress 事件增加 SSE 流量] → 只在任务状态或活动摘要发生变化时发布，不为每个 token 或心跳发布任务事件。

## Migration Plan

1. 先增加 Protocol 类型、事件枚举和生成 Client 类型。
2. 增加 Server 的任务快照投影和 Application 的父 Session 进度事件。
3. 增加 ChatSurface 的快照合并、事件去重和只读面板。
4. 运行 focused tests、包级 typecheck 和根目录 `bun run check`。
5. 新字段全部可选；回滚时移除面板消费不会影响既有 Session 执行和恢复。
