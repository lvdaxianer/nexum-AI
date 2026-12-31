# Tasks

## 1. Session 任务进度契约与 Runtime 投影

- [x] 1.1 在 Protocol 中增加任务进度快照、任务状态和 `orchestration.task.updated` 事件数据类型，并运行 `bun run generate`（从 `packages/nexum-client`）验证生成 Client 与协议类型一致
- [x] 1.2 在 Application/Server 中从持久化编排执行快照聚合逐任务状态、计数和安全活动摘要，并通过父 Session state 返回；用 application/server focused tests 验证 queued、running、completed、blocked、failed、cancelled、多 delegation 和重复事实场景
- [x] 1.3 在编排执行状态变化时发布有序的父 Session 任务进度事件，并验证事件包含计划/任务/执行关联、重复发布可去重，且事件发布失败不改变 Runtime 结果

## 2. ChatSurface 进度面板

- [x] 2.1 在 ChatSurface 初始化和事件循环中合并任务快照，处理 Session 切换、重复事件、迟到活动和游标恢复；用 focused tests 验证终态保护和恢复不重复创建任务
- [x] 2.2 增加默认收起的任务 Icon 与只读展开面板，展示完成数、任务状态、依赖和当前活动，并验证无任务时不渲染入口、窄屏不产生横向溢出、按钮具备可访问状态
- [x] 2.3 更新中英文文案和样式，并运行 ChatSurface 包级 typecheck、测试和根目录 `bun run check` 验证交互与现有聊天流程无回归

## 3. 集成验证

- [x] 3.1 运行 OpenSpec 校验、受影响包测试、公共协议生成后的类型检查和完整 lint/typecheck，核对变更只涉及任务进度需求范围

> 验证说明：按项目要求尝试执行 `bun run generate`，但仓库不存在 `packages/client`，实际包为 `packages/nexum-client`，且该包没有 `generate` script；已通过 Client、Surface Adapter、Protocol 的类型检查替代验证，并未手工修改生成文件。

## Workflow follow-up

- 在所有实现任务、代码审查、验证和审计通过后归档 OpenSpec change。
