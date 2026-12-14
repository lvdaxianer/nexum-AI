# Tasks

## 1. ChatSurface 取消终态收敛

- [x] 1.1 为取消成功但终态事件延迟的任务计时行为增加失败测试，验证任务立即变为 `final` 且后续 waiting 摘要不能重新启动计时
- [x] 1.2 在取消请求成功边界冻结当前任务计时、关闭取消忙碌态并保持失败重试路径，验证 `packages/nexum-chat-surface` 任务计时测试通过

## 2. Server 终态任务摘要投影

- [x] 2.1 为终态 Session 搭配旧 `recovery_waiting` execution 的状态快照增加失败测试，同时验证 recovery 端点仍返回真实 waiting 状态
- [x] 2.2 让 Session 状态快照按终态时间投影最终任务摘要，验证 `packages/nexum-server` Protocol 测试通过且不改变公共路径与字段兼容性

## 3. 集成验证与审计

- [x] 3.1 运行受影响包的测试、类型检查和仓库级 `bun run check`，确认取消、恢复、流式生命周期回归均通过
- [x] 3.2 对实现执行计划一致性、代码规范、前端交互可靠性和后端可靠性审计，修复审计发现后重新验证

## Workflow follow-up

- OpenSpec 任务全部完成后归档变更，并确认 `develop` 集成分支包含任务提交。
