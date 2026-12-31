# Proposal

## Why

当前编排任务已经在 Runtime 中产生结构化计划和执行状态，但 ChatSurface 主要展示聊天内容、运行阶段和 Goal 摘要，用户无法在不阅读长消息的情况下判断整体任务已经执行到哪里。需要一个默认收起、可随时展开的只读进度面板，让任务状态以系统快照为准并在执行过程中实时更新。

## What Changes

- 增加 Session 级任务进度快照，公开每个编排任务的标题、依赖、状态、当前活动和更新时间。
- 让任务状态由 Runtime 的持久化编排状态和执行事件驱动，支持 queued、running、completed、blocked、failed、cancelled 等状态。
- 通过初始 Session 状态快照和带游标的 SSE 增量事件，让前端能够在首次加载、实时执行、断线重连和事件窗口过期后恢复正确进度。
- 在 ChatSurface 增加默认收起的任务进度 Icon；点击后展开只读面板，显示完成数量、当前任务和任务列表。
- 当前任务展示可读的执行活动，例如模型阶段、工具调用、等待子任务或等待交互；任务终态不得被迟到的活动事件覆盖。

## Capabilities

### New Capabilities

- `task-progress-panel`: 提供 Session 编排任务的可恢复进度快照、增量更新和只读可视化面板。

### Modified Capabilities

- `orchestration-runtime`: 扩展编排执行状态的公开投影，使任务级状态和当前活动可以被 Surface 消费。
- `chat-surface`: 增加默认收起的任务进度入口、任务列表展示和 SSE/快照恢复行为。

## Impact

- Protocol：新增任务快照、任务状态和任务进度事件的数据契约；公共协议变化后需要重新生成 Client。
- Core / Persistence：从编排计划、委派状态、运行阶段和子任务事件聚合可恢复的任务投影。
- Server：在 Session state 中返回任务进度快照，并在对应 Session SSE 流发布任务级进度更新。
- Client / ChatSurface：加载、合并、去重和恢复任务进度，并渲染 Icon 与展开面板。
- Tests：增加协议投影、事件顺序/重连、终态保护和面板交互测试。
