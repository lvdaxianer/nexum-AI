# Tasks

## 1. 历史合并顺序回归

- [x] 1.1 在 `packages/nexum-chat-surface/test/chat-projection.test.ts` 增加乐观 user 与终态 user/assistant/tool 历史合并的回归测试，断言附件展示数据保留、乐观 user 继承 canonical `historyIndex` 且排序位于 assistant/tool 之前；运行 focused 测试确认当前实现按预期失败或受既有 Solid JSX 测试环境阻断并记录证据。

## 2. 历史合并修复

- [x] 2.1 修改 `packages/nexum-chat-surface/src/chat-surface.tsx` 的 `mergeHistoryItems`，按出现次数匹配非历史 user，保留当前展示条目并继承历史位置，再通过现有排序规则返回合并结果；Bun focused runner 受既有 Solid JSX 转换问题阻断，使用真实源码的 Vite SSR smoke 验证顺序和展示数据通过，并确认重复 Prompt 不会互相覆盖。

## 3. 集成验证

- [x] 3.1 运行 `packages/nexum-chat-surface` 的 focused 测试、完整包测试和 `bun typecheck`，再运行仓库级 `bun run check`；记录 focused/full runner 的既有 Solid JSX 兼容性阻断，包级可运行测试、类型检查、SSR smoke 和仓库级检查均通过。

## Workflow follow-up

- 通过代码审查、前端交互规范检查、OpenSpec 校验和最终验证后提交任务分支。
- 将任务分支合并回 `.source_branch` 指定的 `develop`，完成分支和 worktree 清理。
- 归档 `chat-ordering-fix` OpenSpec 变更并验证归档结果。
