# Design

## Context

参见 `proposal.md` 的 Why。当前任务摘要由执行记录状态投影而来，`recovery_waiting` 会被映射为活动等待；同时 ChatSurface 的取消成功路径只更新 Session 状态，依赖后续 SSE 终态事件停止计时。本变更必须兼容既有 recovery 语义和事件重放。

## Goals / Non-Goals

**Goals:**

- 让取消成功后的页面立即停止活动计时，并保持可核对的最终耗时。
- 让终态 Session 的状态快照不再暴露活动中的旧 waiting 摘要。
- 让重复终态事件、刷新和 recovery API 保持幂等且语义稳定。

**Non-Goals:**

- 不改模型适配器协议、SSE 事件名称或公共 HTTP 路径。
- 不改变运行中 Session 的权限等待、问题等待和进程恢复策略。
- 不引入新的轮询、后台任务或组件库依赖。

## Decisions

### 1. 在任务摘要投影边界处理终态 Session

扩展服务端任务摘要投影，使调用方可传入 Session 的终态时间。只要 Session 已是 `completed`、`failed` 或 `cancelled`，该时间就优先于执行记录的 `recovery_waiting` 状态，将快照中的任务投影为 `final`，并按服务端开始时间计算最终耗时。

这样可以保留 recovery 端点对真正等待恢复记录的 `waiting` 语义，同时修复 Session 状态快照的陈旧活动态。备选方案是直接隐藏任务摘要，但会丢失刷新后的最终耗时，不符合 task-duration 规格。

### 2. 在取消请求成功边界冻结 ChatSurface 计时

取消适配器返回成功后，ChatSurface 立即把当前任务摘要转换为 `final`，同时将 Session 设为 `cancelled`、关闭取消忙碌态并禁止重复取消。后续 SSE 终态事件仍按现有序号和 executionID 合并规则处理；已冻结的任务摘要拒绝旧的 running/waiting 回退。

这样覆盖了终态事件延迟、网络重连和事件流暂时断开的窗口。取消失败仍保留当前任务和输入上下文，解除忙碌态并显示可重试错误。

### 3. 用回归测试覆盖跨边界一致性

- ChatSurface 测试验证取消后的任务摘要立即为 final，且后续 waiting 不能重新启动计时。
- Server Protocol 测试验证终态 Session 搭配旧 `recovery_waiting` 记录时返回 final 摘要，并保留 recovery 端点的 waiting 结果。
- Core 现有取消生命周期测试作为上游请求结束、终态事件和执行记录结算的基线；仅在其失败时追加最小测试。

## Risks / Trade-offs

- [Risk] Session 状态与 execution 记录短暂不一致时，快照可能提前显示 final。→ 仅使用已持久化的终态 Session 状态作为覆盖条件，且终态摘要仍使用安全时间字段，不改变执行记录本身。
- [Risk] 取消响应成功但 SSE 断开，页面只收到本地 final。→ 刷新时由服务端终态覆盖恢复，事件重连不会让已冻结计时回退。
- [Risk] 旧数据缺少任务开始时间。→ 保持现有安全投影规则，缺少开始时间时不生成任务摘要，不阻塞聊天。

## Migration Plan

无需数据迁移。代码发布后，新的 Session 状态快照按终态规则投影；历史 execution 记录不被改写，仍可通过 recovery 端点读取其真实持久化状态。
