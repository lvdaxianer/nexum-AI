# Tasks

## 1. 结构化编排计划协议

- [x] 1.1 在 Core Loop Hook 协议中增加 `OrchestrationPlan`、task、delegation、strategy 和执行状态类型，定义 Plugin 到 Runtime 的 typed handoff；为非法策略、重复 ID、悬空依赖和循环依赖补充 RED 测试。
- [x] 1.2 修改需求编排 Plugin：返回经过 schema 校验的 `orchestrationPlan`，同时保留可读 runtime message；短请求和 `shouldDecompose=false` 不产生自动执行计划。
- [x] 1.3 运行 Core、Builtin Plugins focused tests 和 typecheck，完成 plan-implementation consistency audit、code-review-spec 和 per-task audit，提交并合并 T1。

## 2. Runtime 编排执行器

- [x] 2.1 增加 `OrchestrationExecutor` 端口和计划提交/状态/取消/恢复语义，保存稳定 plan/delegation identity。
- [x] 2.2 将 delegation DAG 调度接入现有 `NexumSubagentCoordinator.spawn/fork`，实现并行、串行和 hybrid 策略及容量/权限边界。
- [x] 2.3 补充 Application integration tests，证明复杂计划不依赖主模型再次调用 subagent 也会创建 child。

## 3. 生命周期、workspace 与恢复

- [x] 3.1 持久化编排事件、child receipt、失败和取消状态，支持 Runtime 重启后的幂等恢复。
- [x] 3.2 将 Git worktree/非 Git 隔离目录状态接入 delegation 生命周期，默认进入 review-ready，不自动合并主分支。
- [x] 3.3 补充冲突、重试、迟到事件、workspace cleanup 和父 Session 终态测试。

## 4. 集成验收与交付

- [x] 4.1 完成必要的多语言运行时状态/编排展示和文档更新。
- [x] 4.2 运行受影响包 tests、`bun run check`、OpenSpec verify 和真实工作台浏览器验证。
- [x] 4.3 完成最终审计、OpenSpec 归档、分支合并、worktree 清理和 `git push`。
