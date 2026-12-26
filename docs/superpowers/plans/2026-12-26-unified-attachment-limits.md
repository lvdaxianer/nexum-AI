# Unified Attachment Limits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 Server、Client adapter 和 ChatSurface 使用同一份可配置的附件单文件/批次大小限制，并保留默认值与图片 inline 安全边界。

**Architecture:** Server 在启动时归一化 `NexumServerOptions` 中的附件限制，并通过只读 experimental HTTP endpoint 暴露有效值；Prompt 和资源上传复用同一对象做最终校验。默认 adapter 读取该 endpoint，ChatSurface 将动态限制注入附件校验函数；旧 adapter 或读取失败时回退到相同默认值并保留用户输入。

**Tech Stack:** Bun、TypeScript、Nexum Server HTTP API、Nexum Client code generation、ChatSurface/Solid、Bun test、OpenSpec。

---

### Task 1: Server authoritative limits

**Files:**
- Modify: `packages/nexum-server/src/index.ts`
- Test: `packages/nexum-server/test/attachment-limits-api.test.ts`
- Test: `packages/nexum-server/test/server.test.ts` or the focused attachment API test

- [ ] Write failing tests for default/custom limits, invalid startup values, endpoint response, and configured Prompt/resource boundary errors.
- [ ] Run `bun test test/attachment-limits-api.test.ts` from `packages/nexum-server` and confirm the new behavior fails.
- [ ] Add `NexumAttachmentLimits`, defaults, option fields, startup normalization, and `GET /api/experimental/nexum/attachment-limits`.
- [ ] Replace hardcoded per-file/batch checks with the effective limits while preserving `maxInlineImageBytes` for inline images and stable error responses.
- [ ] Run the focused Server tests and confirm all pass.
- [ ] Commit with `🐛 fix(server): 统一附件大小限制` and `Refs: OpenSpec unified-attachment-limits task 1`.

### Task 2: Client and adapter contract

**Files:**
- Modify: `packages/nexum-client/src/index.ts`
- Modify: `packages/nexum-surface-adapter/src/index.ts`
- Test: `packages/nexum-surface-adapter/test/adapter-contract.test.ts`
- Test: `packages/nexum-surface-adapter/test/default-adapter.test.ts`

- [ ] Write failing adapter tests for the new optional capability and default endpoint mapping.
- [ ] Run the focused adapter tests and confirm the capability is absent before implementation.
- [ ] Add the generated client method through the public Server HttpApi workflow; do not edit generated client output manually.
- [ ] Add the optional adapter method and map the endpoint response to a typed limits object while preserving older custom adapters.
- [ ] Run `bun run generate` from `packages/client` as required by the repository instructions, then run focused adapter tests.
- [ ] Commit with `✨ feat(adapter): 暴露附件限制能力` and `Refs: OpenSpec unified-attachment-limits task 2`.

### Task 3: ChatSurface dynamic validation

**Files:**
- Modify: `packages/nexum-chat-surface/src/attachment-context.ts`
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`
- Modify: `packages/nexum-chat-surface/src/index.ts`
- Test: `packages/nexum-chat-surface/test/attachment-context.test.ts`
- Test: `packages/nexum-chat-surface/test/chat-file-context.test.ts`

- [ ] Write failing tests for custom single-file/batch errors, image effective limit, old adapter defaults, and discovery failure preserving selected files.
- [ ] Run focused ChatSurface tests and confirm the dynamic cases fail.
- [ ] Add a typed default limits object and make file/batch validation accept an optional effective limits argument without changing existing callers.
- [ ] Load limits during ChatSurface initialization, keep the current limits on discovery failure, and use them for file/paste/summary validation and messages.
- [ ] Run focused ChatSurface tests, then run package typecheck.
- [ ] Commit with `🐛 fix(chat-surface): 使用动态附件限制` and `Refs: OpenSpec unified-attachment-limits task 3`.

### Task 4: Documentation and final verification

**Files:**
- Modify: `apis/nexum.md`
- Modify: `openspec/specs/attachment-context/spec.md`
- Modify: `openspec/specs/attachment-resource/spec.md`
- Modify: `openspec/specs/multimodal-prompt/spec.md`
- Modify: `openspec/changes/unified-attachment-limits/tasks.md`

- [ ] Document the endpoint, options, defaults, image inline boundary, success response, and caller-safe errors in the existing Nexum API module document.
- [ ] Synchronize delta specs into main specs and mark each completed task only after its audit passes.
- [ ] Run `openspec validate unified-attachment-limits --strict`, all focused tests, `bun run check`, and `git diff --check`.
- [ ] Perform code review, frontend interaction review, backend reliability review, and plan consistency audit.
- [ ] Archive the OpenSpec change, merge the task branch into `develop`, verify ancestry and clean status, then remove the task worktree and branch.
