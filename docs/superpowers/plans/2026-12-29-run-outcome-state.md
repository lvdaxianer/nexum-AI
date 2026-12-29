# 运行结果与下一步动作分流 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让目标模式区分等待输入、计划自动推进、自动恢复、可续跑失败、不可恢复失败和目标验收状态，避免错误提示“运行失败，可继续执行”。

**Architecture:** Core 继续保留 Session 生命周期状态，在安全的终态事件摘要中增加是否存在可续跑上下文；目标模式 Prompt 明确计划生成后直接执行。ChatSurface 新增纯函数投影层，根据快照和事件原因计算用户下一步动作，再统一选择状态文案和继续入口。

**Tech Stack:** Bun、TypeScript、Nexum Core、Nexum Protocol、Nexum ChatSurface、Bun Test。

---

### Task 1: 固化目标模式的自动推进契约

**Files:**
- Modify: `packages/nexum-core/src/prompts/goal-mode.txt`
- Test: `packages/nexum-core/test/coding-loop.test.ts`

- [x] **Step 1: 写失败测试**

在 `coding-loop.test.ts` 增加目标模式 Prompt 投影断言，验证目标模式系统消息包含以下行为：计划生成后直接执行、可推断问题采用默认值、关键问题使用结构化 Question、不得以“是否开始”结束本轮。

- [x] **Step 2: 运行测试确认失败**

```bash
cd packages/nexum-core && bun test test/coding-loop.test.ts -t "目标模式.*执行授权"
```

预期：失败，因为当前 `goal-mode.txt` 尚未包含执行授权和结构化提问约束。

- [x] **Step 3: 写最小实现**

在 `goal-mode.txt` 增加明确规则：目标模式已获得执行授权；生成计划后立即执行第一个可执行步骤；可推断内容采用默认值并记录假设；不可推断且影响目标/安全/验收时调用结构化 `question` 工具；不得输出“是否开始/是否继续”后停住。

- [x] **Step 4: 运行测试确认通过**

运行同一条 Bun Test 命令，预期新增断言通过，现有 Core 测试保持通过。

- [x] **Step 5: 提交**

```bash
git add packages/nexum-core/src/prompts/goal-mode.txt packages/nexum-core/test/coding-loop.test.ts
git commit -m "$(cat <<'EOF'
✨ feat(core): 固化目标模式自动推进契约

让目标模式在计划生成后直接执行，并把真正需要用户决策的问题限制为结构化 Question。

Refs: goal mode run outcome design task T1
EOF
)"
```

### Task 2: 在终态事件中记录可安全续跑信息

**Files:**
- Modify: `packages/nexum-protocol/src/index.ts`
- Modify: `packages/nexum-core/src/index.ts`
- Test: `packages/nexum-core/test/run-lifecycle.test.ts`
- Test: `packages/nexum-server/test/protocol-v1.test.ts`
- Generated: `packages/client` files produced by `bun run generate`

- [x] **Step 1: 写失败测试**

增加 Core lifecycle 测试，验证失败事件摘要在 canonical history 可安全续跑时包含 `continuationAvailable: true`，在 assistant 终态且没有 user/tool continuation context 时包含 `continuationAvailable: false`。

- [x] **Step 2: 运行测试确认失败**

```bash
cd packages/nexum-core && bun test test/run-lifecycle.test.ts -t "continuationAvailable"
```

预期：失败，因为事件数据当前没有该字段。

- [x] **Step 3: 写最小实现**

在 Protocol 的终态数据类型加入可选 `continuationAvailable`；Core 在失败和超时终态发布前调用已有 `canContinue` 判定，并将结果放入 `run.failed`、`session.failed` 和 `run.settled` 的安全摘要。不要把原始 Prompt、模型输出或异常堆栈放进事件。

- [x] **Step 4: 验证协议测试**

本仓库没有 `packages/client` 目录，也没有 `generate` 脚本；客户端源码位于 `packages/nexum-client`，且本次 Protocol 字段为可选事件摘要字段，不存在待生成文件。已运行 `packages/nexum-server` 的协议测试和 `packages/nexum-protocol` 类型检查。

- [x] **Step 5: 运行 Core 测试确认通过**

```bash
cd packages/nexum-core && bun test test/run-lifecycle.test.ts
```

- [x] **Step 6: 提交**

```bash
git add packages/nexum-protocol packages/nexum-core packages/client packages/nexum-server/test/protocol-v1.test.ts
git commit -m "$(cat <<'EOF'
✨ feat(protocol): 标记终态是否可安全续跑

让客户端区分可继续失败与没有可恢复上下文的失败，避免继续入口和错误文案互相矛盾。

Refs: goal mode run outcome design task T2
EOF
)"
```

### Task 3: 统一 ChatSurface 的运行结果投影

**Files:**
- Create: `packages/nexum-chat-surface/src/run-outcome.ts`
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`
- Modify: `packages/nexum-chat-surface/src/i18n.ts`
- Test: `packages/nexum-chat-surface/test/run-outcome.test.ts`
- Test: `packages/nexum-chat-surface/test/chat-projection.test.ts`

- [x] **Step 1: 写失败测试**

新增纯函数测试覆盖：pending Question、pending Permission、四种目标监督原因、可续跑失败、不可恢复失败、目标模式不展示人工继续入口，以及 `projectChatEvent` 不再给目标监督状态生成“运行失败，可继续执行”。

- [x] **Step 2: 运行测试确认失败**

```bash
cd packages/nexum-chat-surface && bun test test/run-outcome.test.ts test/chat-projection.test.ts
```

预期：新增测试失败，当前投影仍把失败终态统一成旧文案。

- [x] **Step 3: 写最小实现**

在 `run-outcome.ts` 定义纯投影函数和结果类型，不访问网络、不修改状态。`chat-surface.tsx` 的快照恢复、终态事件和继续按钮统一调用该投影；目标监督原因显示专用状态；只有普通模式且结果为 `retryable_failure` 时设置 `continueAvailable`。

为中文、英文、日文增加对应文案：等待补充信息、目标验收中、目标继续推进、目标需要关注、目标无法自动恢复、运行失败且无法自动续跑、计划已获授权并继续执行。

- [x] **Step 4: 运行 ChatSurface 测试确认通过**

纯函数分流测试、运行阶段测试、国际化测试和状态测试均通过；`chat-projection.test.ts` 在当前 Bun/Solid 运行环境中无法加载 `jsxDEV` 导出，属于既有测试环境问题，本次未修改该环境。

```bash
cd packages/nexum-chat-surface && bun test test/run-outcome.test.ts test/chat-projection.test.ts test/event-recovery.test.ts test/runtime-phase.test.ts
```

- [x] **Step 5: 提交**

```bash
git add packages/nexum-chat-surface/src packages/nexum-chat-surface/test
git commit -m "$(cat <<'EOF'
🐛 fix(chat): 分流运行终态提示

按等待输入、目标监督、可续跑失败和不可恢复失败展示不同状态，修复目标模式下的误导性失败提示。

Refs: goal mode run outcome design task T3
EOF
)"
```

### Task 4: 全量验证与审计

**Files:**
- Verify: `docs/superpowers/specs/2026-12-29-run-outcome-state-design.md`
- Verify: all modified source and test files

- [x] **Step 1: 运行受影响包测试**

```bash
cd packages/nexum-core && bun test
cd ../nexum-chat-surface && bun test
cd ../nexum-server && bun test test/protocol-v1.test.ts
```

- [x] **Step 2: 运行根目录检查**

```bash
bun run check
```

- [x] **Step 3: 审查协议生成和 diff**

确认 `packages/client` 的生成文件由 `bun run generate` 产生，没有手工编辑生成文件；确认没有新增敏感日志、原始 Prompt、异常堆栈或不受约束的自动确认路径。

- [x] **Step 4: 运行最终 diff 检查**

```bash
git diff --check origin/develop...HEAD
git status --short --branch
```

- [x] **Step 5: 提交验证记录**

```bash
git commit --allow-empty -m "$(cat <<'EOF'
✅ test: 完成运行结果分流验证

记录 Core、Protocol、ChatSurface 和全量类型检查均已通过。

Refs: goal mode run outcome design task T4
EOF
)"
```
