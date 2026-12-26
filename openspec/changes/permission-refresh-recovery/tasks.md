# Tasks

## 1. Adapter interaction snapshot

- [x] 1.1 在 `ChatProtocolAdapter` 暴露可选的 interactions 快照读取能力，并让默认 adapter 调用现有 Session interactions API；先用 adapter contract/default-adapter 测试验证请求路径、返回值和旧自定义 adapter 兼容性，再完成实现。

## 2. ChatSurface refresh recovery

- [x] 2.1 增加 pending interaction 合并与状态投影测试，覆盖浏览器刷新恢复 Permission/Question、排除 recovery_required、历史请求无 pending 时清除等待态，以及旧空响应不能覆盖新请求。
- [x] 2.2 实现 ChatSurface 初始化与 `refreshPending` 的 interactions 合并、generation guard、等待态一致性和失败保留行为；验证 `packages/nexum-chat-surface` focused tests 通过，且 request ID、敏感字段和已有回复流程不变。

## 3. Integration verification

- [ ] 3.1 运行受影响 package 的 typecheck/test、OpenSpec strict validation 和根目录 `bun run check`；检查日志与失败提示仅使用现有 trace/request 关联和安全摘要，不泄露交互资源原文。

## Workflow follow-up

- 通过 code-review-spec、logging-boundaries、backend-reliability-guidelines、frontend-interaction-guidelines 和 plan-implementation consistency audit 后，执行 per-task audit。
- 每个任务通过独立审计后立即标记完成并提交；全部任务完成后归档 OpenSpec change，并将任务分支合并回 `develop`。
