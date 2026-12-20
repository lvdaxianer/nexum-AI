# 运行中输入转向实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 ChatSurface 在 Session 运行或重试期间保持输入可编辑，并将新的用户输入通过现有 `session.steer` 能力送入当前运行；等待权限/问题回答时仍保持安全阻断。

**Architecture:** 在 `ChatProtocolAdapter` 增加 `steerMessage` 能力，默认适配器映射到已经存在的 Nexum steer endpoint。ChatSurface 用一个纯 admission 判定区分普通 prompt、运行中 steer 和交互等待阻断；steer 不创建新的 thinking 条目、不重置当前任务状态，失败时恢复草稿与附件。

**Tech Stack:** TypeScript, SolidJS, Bun test, Nexum Client, OpenSpec, Playwright/browser regression

---

## 1. 完成规格与计划门禁

- [ ] 在 `openspec/changes/running-input-steer/` 补齐 `tasks.md`，包含 adapter、ChatSurface、验证、合并和清理任务。
- [ ] 执行 `openspec validate --change running-input-steer --strict`，修复所有规格错误后再进入代码修改。
- [ ] 复核本计划与设计文档，确认不修改 HTTP/Server 协议，因此不运行 client codegen。

## 2. Adapter：先写失败测试，再实现 steer 映射

### 2.1 写失败测试

- [ ] 修改 `packages/nexum-surface-adapter/test/default-adapter.test.ts`，调用 `adapter.steerMessage`，断言请求为 `POST /api/nexum/session/<id>/steer`，请求体保留文本、Skill 和附件。
- [ ] 修改 `packages/nexum-surface-adapter/test/adapter-contract.test.ts`，将 `steerMessage` 加入协议操作清单和完整 fixture。
- [ ] 运行：

  ```bash
  cd packages/nexum-surface-adapter
  bun test test/default-adapter.test.ts test/adapter-contract.test.ts
  ```

  预期：在实现前因缺少 steer 方法/路径映射而失败。

### 2.2 实现 adapter

- [ ] 在 `packages/nexum-surface-adapter/src/index.ts` 将 `steerMessage` 加入 `CHAT_PROTOCOL_METHODS`，在 `ChatProtocolAdapter` 中作为可选能力声明，并在默认适配器中调用 `client.experimental.nexum.session.steer`。
- [ ] 保持输入类型复用 `ChatMessageInput`，不复制协议 payload，不改 Server/Protocol endpoint。
- [ ] 重新运行 adapter focused tests，预期全部通过。

## 3. ChatSurface：运行中输入路由

### 3.1 写失败测试

- [ ] 新增 `packages/nexum-chat-surface/test/running-input-steer.test.ts`，覆盖 `running`/`retrying` 返回 `steer`、idle/completed 返回普通 `prompt`、permission/question/no-session 返回 `blocked`。
- [ ] 运行：

  ```bash
  cd packages/nexum-chat-surface
  bun test test/running-input-steer.test.ts
  ```

  预期：在实现 admission 判定前失败。

### 3.2 实现发送路由和恢复语义

- [ ] 在 `packages/nexum-chat-surface/src/chat-surface.tsx` 增加带中文 JSDoc 的纯 admission 判定函数。
- [ ] 将 `inputLocked` 改为只阻断 `awaiting permission`、`awaiting question` 和 `no session`，使 `running`/`retrying` 的 textarea、附件和发送按钮可用。
- [ ] 重构 `sendPrompt`：普通状态调用 `sendMessage`；运行/重试状态调用 `steerMessage`；steer 成功仅清空本次输入并显示已转向反馈，保留当前 run 的 status、计时、取消能力和事件订阅。
- [ ] 保留本地 admission 的 `busy` 防抖，避免同一输入重复请求；steer 失败恢复原始文本、Skill 引用和附件，并恢复发送前状态。
- [ ] adapter 缺少 `steerMessage` 时给出稳定的 `ChatProtocolError`，不伪造成功或静默丢弃输入。
- [ ] 运行 ChatSurface focused tests，预期全部通过。

## 4. 文案和静态契约

- [ ] 在 `packages/nexum-chat-surface/src/i18n.ts` 为中英日增加 steer placeholder、hint、成功反馈和不支持错误文案。
- [ ] 让输入框在运行中明确提示“可继续输入/将转向当前任务”，等待权限或问题时继续展示原有阻断提示。
- [ ] 运行 `bun test test/i18n.test.ts test/running-input-steer.test.ts`，预期全部通过。

## 5. 包级和仓库级验证

- [ ] 在 `packages/nexum-surface-adapter` 和 `packages/nexum-chat-surface` 分别运行 `bun typecheck`。
- [ ] 从仓库根目录运行 `bun run check`；测试命令仍只从包目录执行，符合项目约束。
- [ ] 用 `git diff --check`、`git status --short` 和目标分支 diff 复核没有生成文件误改或无关改动。

## 6. 浏览器回归

- [ ] 启动/刷新本地开发服务，使其加载当前实现。
- [ ] 在浏览器创建或打开真实 Session，提交一个足够长的任务。
- [ ] 在状态显示运行/思考时直接输入“停止当前方向，先总结已完成内容并继续”，确认输入框没有被禁用、提交无需刷新、服务端收到 steer，且原任务没有被错误地当作第二个独立 prompt。
- [ ] 记录可观察证据：输入控件可编辑、steer feedback 出现、事件流继续、无页面刷新。

## 7. 提交、合并和清理

- [ ] 在 task worktree 中提交实现与规格更新，使用 `feat(chat): allow steering during active runs` 形式的 conventional commit。
- [ ] 回到 integration checkout，以 `multilingual-docs` 为当前分支执行 `git merge --no-ff <task-branch>`。
- [ ] 验证 `git merge-base --is-ancestor <task-branch> multilingual-docs`、`git status --short` 为空，并确认合并提交包含 adapter、ChatSurface、测试和规格文件。
- [ ] 只有在上述验证通过后删除 task worktree 与本地 task branch；不自动 push，除非用户另行要求。
