# Tasks

## 1. Runtime 组合与回归测试

- [ ] 1.1 先添加 Application Runtime 组合层回归测试，证明宿主 `prompt.received` Hook 运行后分享 resolver 才把 `publish_workspace_file_preview` 放入同一 Session 的 Tool catalog；在未修复代码上运行该测试并确认按预期失败。
- [ ] 1.2 在 `NexumRuntimeOptions` 暴露 `loopHooks?: NexumLoopHookPort`，并在 Runtime 组合层按宿主后 Plugin 的顺序执行两者、合并字段和 `runtimeMessages`；运行新增回归测试和受影响 Application 测试确认通过。
- [ ] 1.3 验证宿主和 Plugin 的 runtime messages 都被保留且顺序稳定，并检查现有编排计划校验/提交测试没有回归。

## 2. 构建与发布

- [ ] 2.1 运行 `bun run check`、受影响包测试、`bun run build:packages`、`bun run pack:nexum` 和 `bun run verify:nexum`，确认源码、类型和发布 tarball 均包含宿主 Hook 修复且无 workspace 泄漏。
- [ ] 2.2 发布 `nexum-ai@1.3.4`，用 registry 查询和临时安装验证公开 `nexum-ai/application` 声明包含 `NexumRuntimeOptions.loopHooks`。

## 3. Craft Runtime 集成

- [ ] 3.1 将 `nexum-craft/nexum-runtime/package.json` 与 lockfile 的精确依赖更新到 `nexum-ai@1.3.4`，重新安装依赖并通过 Runtime 的 typecheck 和测试。
- [ ] 3.2 重启 Craft Runtime，验证进程启动成功、健康状态可用且实际安装版本为 `1.3.4`；通过运行时组合链路确认明确分享 Prompt 暴露 Tool，普通 Prompt 不暴露。

## Workflow follow-up

- Archive the OpenSpec change after implementation, review, and verification gates pass.
- Merge the task branch into `develop` and preserve unrelated user changes in `nexum-craft`.
