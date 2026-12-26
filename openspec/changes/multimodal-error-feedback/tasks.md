# Tasks

## 1. 图片能力错误反馈与异步日志

- [x] 1.1 在 `packages/nexum-server` 与相关 Core 运行路径中统一图片能力错误文案和稳定分类；为同步 admission、异步执行失败和未预期同步抛错补充最小回归测试，先运行 `bun test test/server.test.ts` 确认 RED，再实现并验证 focused tests 通过。
- [x] 1.2 为异步 Prompt 失败补充受控结构化 WARN/ERROR 日志关联字段，覆盖 `requestId`、`traceId`、`sessionID`、`executionID` 和 `failureCode`，并验证日志不含图片 Base64 或凭据。
- [x] 1.3 运行 `bun run check`、OpenSpec strict validate、相关包测试和完整 diff 审查，确认用户提示、HTTP 契约、事件摘要、日志脱敏与现有未知异常兜底均满足规格；`bun run check` 已执行，当前仅被仓库现有的 `@mdgate/doc` 缺失依赖阻断，相关包检查和 focused tests 已通过。

## Workflow follow-up

- 通过 per-task audit 后标记任务完成并创建原子提交。
- 合并回 `develop`，验证 ancestry 后清理 task worktree。
- 完成最终审计并归档 OpenSpec change。
