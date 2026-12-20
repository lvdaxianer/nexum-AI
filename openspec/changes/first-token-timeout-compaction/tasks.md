# Tasks

## 1. Core 首增量 watchdog 与恢复

- [x] 1.1 在 `packages/nexum-core/test` 先增加首增量超时、reasoning 首增量、强制压缩重试、压缩失败和取消恢复的失败测试；再修改 `packages/nexum-core/src/index.ts`，让首增量 watchdog 只计算真实模型增量，并在首次超时后强制压缩且最多重试一次。

## 2. Application / Workbench 配置

- [x] 2.1 在 `packages/nexum-application/src/index.ts` 贯通 `firstTokenTimeoutMs`，在 `packages/nexum-test/src/dev.ts` 增加 `NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS` 默认 10 秒的解析和 runtime 传递，在 `packages/nexum-chat-surface` 增加终态 Session state 对账，并在 `.env.example`、Workbench README 中说明配置。

## 3. Verification and integration

- [ ] 3.1 运行 Core、Application、Server focused tests、`bun run check`，核对事件/journal 顺序和无重复工具副作用；完成 code review、backend reliability 审计、OpenSpec strict validation，合并回 `multilingual-docs`。

## Workflow follow-up

- 每个 task 通过 RED/GREEN、独立审查和 per-task audit 后再标记完成并提交。
- 完成后归档 `first-token-timeout-compaction` OpenSpec change，并确认集成分支 clean。
