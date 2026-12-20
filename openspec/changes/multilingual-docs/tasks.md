# Tasks

## 1. API contract parity

- [x] 1.1 为 `apis/nexum.es.md`、`ja-JP`、`ko-KR`、`pt-BR`、`zh-CN`、`zh-TW` 补充 Prompt queue、Goal lifecycle、interaction snapshot/reply、幂等键和 cursor-expired snapshot 契约；使用实现中的路由与错误码核对，并通过关键 endpoint/token parity 检查。

## 2. Event and Session capability parity

- [x] 2.1 为五个缺失语言版本的 `docs/capabilities/events.*.md` 补充 `afterEventID`、`Last-Event-ID`、transport `sequence = 0` 和 authoritative snapshot recovery；在所有 `docs/capabilities/session.*.md` 增加 Goal object lifecycle 概览，并通过跨语言关键 token 检查。

## 3. Integration verification

- [x] 3.1 在 task worktree 运行 `git diff --check`、OpenSpec strict validation 和文档 parity 检查，确认没有运行时代码或生成 client 文件被修改，并完成独立文档审查。

## Workflow follow-up

- 合并前完成每个 task 的审计并提交到 `agent-runtime`。
- 归档 `multilingual-docs` OpenSpec change，并验证集成分支 clean。
