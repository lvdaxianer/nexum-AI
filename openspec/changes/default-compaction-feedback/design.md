# Design

## Context

当前 Core 已有上下文压缩事件和周期性 `assistant.thinking` 心跳，但内部演示 Runtime 只有在环境变量存在时才创建压缩器，且首个思考心跳要等一个周期后才发布。ChatSurface 已有 thinking 动画和上下文压缩执行节点，问题在于事件到达时机和运行态投影不完整。

## Goals / Non-Goals

**Goals:**

- 让内部演示 Runtime 默认启用现有压缩器，保持阈值可覆盖、可关闭。
- 在模型等待一开始就发布一次现有 thinking 事件。
- 将压缩开始事件纳入 ChatSurface 的运行态反馈。
- 保持事件顺序、终态收敛和现有动画样式不变。

**Non-Goals:**

- 不新增动画、CSS 或新的视觉组件。
- 不改变模型协议、Prompt 结构或持久化消息格式。
- 不实现生产级模型摘要器；继续使用当前内部演示 Runtime 的压缩实现。

## Decisions

### 默认阈值保留在演示 Runtime 配置边界

在 `packages/nexum-test/src/dev.ts` 将缺省阈值解析为 3000。显式正数继续覆盖默认值，显式 0 继续关闭压缩。这样不会把测试/演示专用的压缩器隐式扩散到 Core 的通用 Runtime。

### 首个思考反馈由 Core 心跳函数立即发布

`startThinkingHeartbeat` 在启动定时器前发布一次 `assistant.thinking`，随后沿用原有 5 秒周期心跳。ChatSurface 继续使用已有 `thinking` ChatItem 和动画类，不创建新的前端动画。

### 压缩事件只补运行态，不重复创建提示

ChatSurface 复用已有 `context.compaction.started/completed` 执行节点，并在 `applyEventState` 中把压缩开始视为运行中；模型 `assistant.thinking` 仍负责现有思考动画。终态仍由 `run.settled`/Session 终态事件统一收敛。

## Risks / Trade-offs

- [Risk] 默认压缩会更早丢弃较旧的详细工具输出。→ 保持现有摘要与最近消息策略，并保留环境变量覆盖/关闭能力。
- [Risk] 立即心跳可能在极短模型调用中造成闪烁。→ 只复用已有状态，并由已有终态投影及时移除；这是可接受的即时反馈成本。
- [Risk] 事件重放可能重复触发运行态更新。→ 状态更新保持幂等，仅由已有 `setStatus` 和 `upsertChatItem` 路径处理。

## Migration Plan

无需数据迁移。重启内部演示 Runtime 后默认启用压缩；已有 Session 在下一次 Prompt 前按新阈值处理，已有消息和模型快照保持不变。
