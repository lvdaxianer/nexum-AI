# Tasks

## 1. Runtime 组合与回归测试

- [x] 1.1 先添加 Application Runtime 组合层回归测试，证明宿主 `prompt.received` Hook 运行后分享 resolver 才把 `publish_workspace_file_preview` 放入同一 Session 的 Tool catalog；在未修复代码上运行该测试并确认按预期失败。
- [x] 1.2 在 `NexumRuntimeOptions` 暴露 `loopHooks?: NexumLoopHookPort`，并在 Runtime 组合层按宿主后 Plugin 的顺序执行两者、合并字段和 `runtimeMessages`；运行新增回归测试和受影响 Application 测试确认通过。
- [x] 1.3 验证宿主和 Plugin 的 runtime messages 都被保留且顺序稳定，并检查现有编排计划校验/提交测试没有回归。

## 2. 本地构建验证

- [x] 2.1 运行 `bun run check`、受影响包测试、`bun run build:packages` 和 `bun run pack:nexum`，确认源码、类型和本地 tarball 构建成功；不执行 npm publish 或外部 Runtime 重启。

## Workflow follow-up

- Archive the OpenSpec change after implementation, review, and verification gates pass.
- Merge the task branch into `develop`.
