# Multi-Attachment Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 ChatSurface 和 Nexum 运行时支持最多 15 个、总计不超过 20 MiB 的有序混合附件，同时保持旧单图片和文本-only Prompt 兼容。

**Architecture:** 浏览器端先把附件归一化为有序批次；已知文档提取为文本，图片和未知文件保留为媒体/二进制上下文。Server 在 HTTP 边界重新校验并写入可恢复的 canonical history，Core/Provider 适配器按能力 lowering，多图片按顺序发送，当前不支持的通用文件返回稳定能力错误。

**Tech Stack:** Bun、TypeScript、SolidJS、Nexum Protocol、OpenAI-compatible ModelPort、OpenSpec。

---

### Task 1: Protocol and server attachment boundary

**Files:**

- Modify: `packages/nexum-protocol/src/index.ts`
- Modify: `packages/nexum-core/src/index.ts` (shared attachment types only)
- Modify: `packages/nexum-server/src/index.ts`
- Modify: `packages/nexum-protocol/test/model-contract.test.ts`
- Modify: `packages/nexum-server/test/server.test.ts`
- Generate: `packages/client` generated client output via `bun run generate`

- [ ] **Step 1: Write failing contract tests**

  Add tests for a 15-item mixed attachment batch, a 16th item rejection, arbitrary MIME acceptance, 20 MiB total rejection, legacy single-image input, redacted multi-summary history, and indexed media reads.

- [ ] **Step 2: Run focused tests and verify RED**

  Run from `packages/nexum-protocol`:

  ```bash
  bun test test/model-contract.test.ts
  ```

  Run from `packages/nexum-server`:

  ```bash
  bun test test/server.test.ts
  ```

  Expected: new multi-attachment assertions fail because the public types and server validator still model only image attachments and cap batches at four.

- [ ] **Step 3: Implement the boundary contract**

  Keep `text` required and make `attachments` an ordered array of `{ name, mime, base64 }` with arbitrary non-empty MIME. Normalize missing/legacy kind information at the server boundary, enforce `MAX_PROMPT_ATTACHMENTS = 15` and a 20 MiB decoded total, and extend the historical attachment route with an optional `attachmentIndex` defaulting to `0`. Return stable 400/404 errors before loop admission or persistence.

- [ ] **Step 4: Regenerate and verify GREEN**

  From `packages/client` run:

  ```bash
  bun run generate
  ```

  Then run the focused tests and package checks again:

  ```bash
  cd ../protocol && bun test test/model-contract.test.ts && bun typecheck
  cd ../server && bun test test/server.test.ts && bun typecheck
  cd ../client && bun typecheck
  ```

  Expected: all focused tests pass and generated client types expose the updated attachment contract without hand edits.

- [ ] **Step 5: Commit the task atomically**

  Include the OpenSpec proposal/design/spec/tasks files with this first business-module commit and use a Chinese Conventional Commit with footer `Refs: OpenSpec multi-attachment-input task 1.1`.

### Task 2: Core history and Provider lowering

**Files:**

- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-core/src/attachment-interpreter.ts`
- Modify: `packages/nexum-core/src/context-tokens.ts`
- Modify: `packages/nexum-integrations/src/chat-completions.ts`
- Modify: `packages/nexum-integrations/src/messages.ts`
- Modify: `packages/nexum-integrations/src/model-adapters/responses.ts`
- Test: matching files under `packages/nexum-core/test` and `packages/nexum-integrations/test`

- [ ] **Step 1: Add failing Core and Provider tests**

  Assert that canonical history preserves all attachment summaries, continue reuses the original batch, multiple images lower in order to Provider image parts, and a generic file produces the stable unsupported-capability error without a local path.

- [ ] **Step 2: Run focused tests and verify RED**

  Run from `packages/nexum-core`:

  ```bash
  bun test test/attachment-interpreter.test.ts test/model-adapter.test.ts test/coding-loop.test.ts test/context-token-standard.test.ts
  ```

  Run from `packages/nexum-integrations`:

  ```bash
  bun test test/model-adapter-subpaths.test.ts test/context-token-estimator.test.ts
  ```

- [ ] **Step 3: Implement the minimal runtime changes**

  Introduce the internal `ModelFileAttachment` union alongside `ModelImageAttachment`, preserve attachment order in message snapshots and context estimates, keep image interpretation unchanged, and make Chat Completions/Messages/Responses lower every image while returning the stable multimodal/file capability error for unsupported generic files.

- [ ] **Step 4: Run focused tests and package typechecks**

  Re-run the commands above and then run `bun typecheck` from both `packages/nexum-core` and `packages/nexum-integrations`. Expected: all attachment recovery, lowering, and error tests pass.

- [ ] **Step 5: Commit the task**

  Use `Refs: OpenSpec multi-attachment-input task 2.1` in the commit footer and keep the task limited to Core and Integrations.

### Task 3: ChatSurface multi-attachment interaction

**Files:**

- Modify: `packages/nexum-chat-surface/src/attachment-context.ts`
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`
- Modify: `packages/nexum-chat-surface/src/styles.css`
- Modify: `packages/nexum-surface-adapter/src/index.ts`
- Modify: `packages/nexum-chat-surface/test/chat-file-context.test.ts`
- Modify: `packages/nexum-chat-surface/test/chat-projection.test.ts`
- Add/Modify: attachment parser and interaction tests in `packages/nexum-chat-surface/test`

- [ ] **Step 1: Add failing UI/domain tests**

  Cover `multiple` file selection, append semantics for clipboard images, 15/20 MiB rejection, mixed text/image/binary ordering, per-item retry/remove, send-failure restoration, history rendering of all summaries, and duplicate-send protection.

- [ ] **Step 2: Run the focused ChatSurface tests and verify RED**

  From `packages/nexum-chat-surface` run:

  ```bash
  bun test test/chat-file-context.test.ts test/chat-projection.test.ts test/attachment-context.test.ts
  ```

  Expected: assertions fail because component state, file input, paste handling, prompt assembly, and history projection still assume one attachment.

- [ ] **Step 3: Implement batch parsing and composer state**

  Replace the single attachment signal with an ordered entry array. Set the input element to `multiple`, validate the candidate batch before reading, parse entries independently while preserving indices, render per-item status/actions, and build one Prompt from all prepared entries. Keep the original Prompt and full batch on any submission failure; clear only after adapter acceptance.

- [ ] **Step 4: Implement history and host adapter behavior**

  Project every historical attachment summary, use `attachmentIndex` for lazy image reads, show generic files without rendering Base64, and preserve existing single-image history behavior. Add accessible labels, disabled states, keyboard-safe remove/retry actions, and explicit count/size errors.

- [ ] **Step 5: Run focused tests and typecheck**

  Re-run the focused tests, then run `bun typecheck` from `packages/nexum-chat-surface` and `packages/nexum-surface-adapter`. Expected: all batch interaction and history tests pass.

- [ ] **Step 6: Commit the task**

  Use `Refs: OpenSpec multi-attachment-input task 3.1` in the commit footer.

### Task 4: Integration verification and documentation

**Files:**

- Modify: affected public API documentation under `apis/` if present for the changed module
- Verify: OpenSpec artifacts, generated client, all affected packages, root checks

- [ ] **Step 1: Update public API documentation**

  Document the 15-item/20 MiB Prompt attachment contract, arbitrary MIME handling, indexed historical media read, stable validation errors, and legacy compatibility in the existing module document; do not create one document per endpoint.

- [ ] **Step 2: Run full verification**

  Run:

  ```bash
  bun run check
  cd packages/client && bun run generate
  cd ../protocol && bun test
  cd ../server && bun test
  cd ../core && bun test
  cd ../integrations && bun test
  cd ../chat-surface && bun test
  openspec validate multi-attachment-input --strict
  ```

  Expected: lint, typecheck, affected package tests, generated client consistency, and strict OpenSpec validation all pass.

- [ ] **Step 3: Perform the required reviews and commit**

  Run plan-implementation consistency audit, `code-review-spec`, `frontend-interaction-guidelines`, and per-task audit. Fix every actionable finding, re-run focused and broad checks, mark the corresponding OpenSpec task complete, and commit with `Refs: OpenSpec multi-attachment-input task 4.1`.

---

## Plan self-review

- Spec coverage: `attachment-context` is covered by Tasks 1 and 3; `multimodal-prompt` by Tasks 1 and 2; modified `chat-surface` by Task 3; modified `headless-session-history` by Tasks 1–3.
- Placeholder scan: no `TBD`, `TODO`, or unspecified implementation step remains; the only accepted limitation is the explicitly specified Provider capability error for unknown binary files.
- Type consistency: public `attachments` remains the input array, internal model attachments distinguish image and file lowering, and history reads use `messageIndex` plus optional `attachmentIndex` with default `0`.
