# Design

## Context

`reconcileTerminalState` 每 5 秒读取一次 Session 快照，但此前只在快照状态为 `completed`、`failed` 或 `cancelled` 时继续。`session.recovery.pending` 会先把本地状态设为 `recovering`，所以目标恢复期间的 `idle`/`running` 快照永远无法覆盖本地状态。

## Decision

新增 `shouldReconcileTerminalState(localStatus, sessionStatus)`：

- 后端已经是普通终态时，始终允许对账；
- 本地处于 `recovering` 时，不论后端是 `idle`、`running` 还是普通终态，都允许采纳快照；
- 其他本地状态继续保持原来的终态保护，避免普通运行中的旧快照覆盖当前活动状态。

这样恢复态只负责等待真实快照，不会自行把 Session 判成完成，也不会启动额外恢复循环。

## Non-Goals

- 不调整 Core 的恢复策略或后台任务执行。
- 不把 `recovery_waiting` 直接映射为 Session 完成。
- 不修改 UI 文案和任务计时语义。
