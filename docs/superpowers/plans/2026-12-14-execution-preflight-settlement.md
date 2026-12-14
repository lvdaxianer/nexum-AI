# 执行前置失败终态收敛实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 确保 admission 后发生的模型快照预检失败也能结算为明确的失败终态，避免 Session 永久停留在运行中。

**Architecture:** 将 Coding Loop 的统一异常边界覆盖 Session 读取、模型快照解析、历史和 Prompt 准备及模型循环；复用现有失败事件、Session 状态和 execution settlement。通过 Core 真实实现的回归测试验证模型未被调用且所有状态一致。

**Tech Stack:** Bun、TypeScript、Nexum Core Coding Loop、OpenSpec。

---

### Task 1: 收敛执行前置失败

**Files:**
- Modify: `packages/nexum-core/src/index.ts`
- Test: `packages/nexum-core/test/run-lifecycle.test.ts`
- Check: `openspec/changes/execution-preflight-settlement/`

- [x] **Step 1: 写红灯回归测试**

  为带失效模型快照的 Session 构造真实 Core Coding Loop，令
  `modelSnapshotPort.resolve` 返回不可用，断言模型调用次数为零、运行失败、
  Session 和 execution 均为 `failed`，并出现一次 `run.settled`。

- [x] **Step 2: 运行红灯测试**

  运行 `bun test test/run-lifecycle.test.ts`（工作目录为
  `packages/nexum-core`），确认修复前事件为空且测试失败。

- [x] **Step 3: 实现统一失败边界**

  在 `execute` 初始化生命周期发布与用量统计后，把 Session 读取、模型快照
  解析、历史读取和 Prompt 前置校验放进现有失败处理路径；为模型解析异常
  使用稳定的安全错误消息和 `NEXUM_MODEL_UNAVAILABLE` 失败码。

- [x] **Step 4: 运行聚焦验证**

  运行 `bun test test/run-lifecycle.test.ts` 与 `bun typecheck`，确认生命周期
  测试和 Core 类型检查通过。

- [x] **Step 5: 运行全量验证并审查**

  运行 Core 全量测试及仓库根目录的 `bun run check`，复核变更仅触及本计划
  文件与 OpenSpec 文档，并执行 `openspec validate ... --strict`。
