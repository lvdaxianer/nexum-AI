# Browser Batch Scheduler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Nexum Core 和 Application 中实现由 Runtime 控制的自适应浏览器独立页面巡检批处理。

**Architecture:** Core 提供不依赖 Browser Adapter 的有界调度器；Application 以高层 `browser_inspect_batch` 工具把 URL 集合转换为有序的导航与观察工作项。状态型浏览器动作继续使用现有单步 Tool，避免跨页面复用过期 observation。

**Tech Stack:** TypeScript、Bun test、Nexum Core Browser Port、Nexum Protocol Tool definitions、Nexum Application Browser Tool Runtime。

---

### Task 1: Core 调度器

**Files:**
- Create: `packages/nexum-core/src/browser-batch.ts`
- Create: `packages/nexum-core/test/browser-batch.test.ts`
- Modify: `packages/nexum-core/src/index.ts`

- [x] 先添加默认策略、结果状态、按项顺序执行、预算关闭、失败重试和错误截断的失败测试；确认 RED。
- [x] 实现最小调度器和 Core 导出，并补齐多批次、admission cost、单调时钟和取消边界。
- [x] 重新运行 focused test，确认全部通过。
- [x] 运行 Browser Controller 相关测试；包级 typecheck 记录为既有 `@nexum/function-calling` 依赖错误阻断。

### Task 2: Application 高层工具

**Files:**
- Modify: `packages/nexum-protocol/src/browser-runtime.ts`
- Modify: `packages/nexum-protocol/src/index.ts`
- Modify: `packages/nexum-application/src/browser-tool-runtime.ts`
- Modify: `packages/nexum-application/test/browser-tool-runtime.test.ts`
- Modify: `packages/nexum-core/src/browser-batch.ts`
- Modify: `packages/nexum-core/src/browser-controller.ts`
- Modify: `packages/nexum-core/test/browser-batch.test.ts`
- Modify: `packages/nexum-core/test/browser-controller.test.ts`

- [x] 添加 Protocol Tool 名称、公共类型和定义测试，并完成 Application RED/GREEN 测试。
- [x] 接入 Core 调度器，按 URL 顺序执行导航与观察并返回每项结果。
- [x] 验证能力门控、URL 边界/脱敏、部分失败、取消、不可重试错误和单步工具回归。
- [x] 运行 Protocol/Application/Core focused test、typecheck 和根级 `bun run check`。

### Task 3: 集成与审计

**Files:**
- Modify: `docs/` 下的 Browser Runtime 文档
- Modify: OpenSpec tasks/spec artifacts

- [ ] 更新使用说明和默认预算示例。
- [ ] 运行相关包测试和根级 `bun run check`。
- [ ] 通过 OpenSpec、代码审查、per-task audit 和最终集成审计。
