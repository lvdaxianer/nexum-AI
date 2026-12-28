# Runtime 宿主 Loop Hook 组合设计

## 背景

`NexumRuntimeOptions` 的消费者可以在组合 Runtime 时提供宿主级 Loop Hook。当前 Application 层只把 Plugin Runtime 的 Hook 交给 Core，宿主 Hook 即使通过 JavaScript 对象传入也不会执行。Craft 的文章分享意图门禁因此无法在 `prompt.received` 阶段更新 Session 决策，动态分享 Tool 的 resolver 会返回空目录。

## 方案

`createEmbeddedRuntime` 在创建 Coding Loop 的组合端口时，使用一个新的 `NexumLoopHookPort`：

1. 对 `prompt.received` 读取现有编排上下文，形成当前组合 Hook 输入。
2. 先调用 `options.loopHooks?.run(...)` 执行宿主 Hook，再取得 Plugin Hook 结果。
3. 合并结果字段，保留现有编排计划校验与提交逻辑；`runtimeMessages` 按 Plugin 在前、宿主在后的顺序拼接。
4. 将组合端口传给 Core，因此 Core 仍在 `prompt.received` 后、工具目录解析前调用它。

宿主 Hook 只负责本地运行时上下文更新，不绕过分享 Tool 自身的 resolver 门禁或 Permission Broker。宿主 Hook 返回的结果只在当前运行上下文生效。

## 测试设计

测试通过真实的 Application Runtime 组合和 Session Tool Resolver 验证：

- 初始状态下，分享 Tool 不出现在 Session catalog。
- 运行组合 Runtime 的 `prompt.received` Hook，宿主 gate 将明确分享 Prompt 记录为显式请求。
- 再解析同一 Session 的 catalog，出现 `publish_workspace_file_preview`。
- 对非分享 Prompt，Tool 仍然不出现。
- 额外断言 Plugin 与宿主的 `runtimeMessages` 都被保留并按规定顺序合并。

## 发布与回滚

发布前执行仓库的 `build:packages`、`pack:nexum`、`verify:nexum` 和相关类型/测试检查，并将 Craft Runtime 的精确版本更新到 `1.3.4`。Runtime 重启后验证进程健康和依赖版本。若启动或回归验证失败，保留旧 Runtime 进程和依赖版本不变，使用上一版本恢复。
