# 历史消息顺序修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让默认适配器和 ChatSurface 都按 canonical `index` 升序恢复历史消息，避免倒序 Runtime 响应导致最新回答显示在最上方。

**Architecture:** 默认 `ChatProtocolAdapter` 在传输边界复制并排序历史页，保证默认消费者拿到稳定顺序；ChatSurface 投影入口再次排序，保护自定义适配器和异常 Runtime。两层均不改变 Protocol 类型、分页元数据或实时事件排序。

**Tech Stack:** TypeScript、SolidJS、Bun test、Nexum Protocol adapter、OpenSpec。

---

### Task 1: 为默认适配器建立失败测试

**Files:**
- Modify: `packages/nexum-surface-adapter/test/default-adapter.test.ts`

- [ ] 构造倒序历史 HTTP 响应。
- [ ] 运行 `bun test test/default-adapter.test.ts`，确认新增断言在未修复前失败。

### Task 2: 实现默认适配器排序

**Files:**
- Modify: `packages/nexum-surface-adapter/src/index.ts:281`
- Test: `packages/nexum-surface-adapter/test/default-adapter.test.ts`

- [ ] 在 `loadHistory` 返回边界创建消息数组副本并按 `index` 升序排序。
- [ ] 保留历史页其余字段和消息内容。
- [ ] 运行适配器测试，确认倒序输入恢复为升序。

### Task 3: 为 ChatSurface 投影建立失败测试

**Files:**
- Modify: `packages/nexum-chat-surface/test/chat-projection.test.ts`

- [ ] 传入倒序 user/assistant/tool 历史。
- [ ] 断言投影顺序和 tool result 的 assistant run 关联。
- [ ] 运行 `bun test test/chat-projection.test.ts`，确认新增断言在未修复前失败。

### Task 4: 实现 ChatSurface 防御性排序

**Files:**
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx:4364`
- Test: `packages/nexum-chat-surface/test/chat-projection.test.ts`

- [ ] 在 `historyItemsFromMessages` 投影前按 `index` 升序处理消息副本。
- [ ] 运行 ChatSurface 投影测试，确认倒序历史显示正确且既有行为不变。

### Task 5: 完成验证与运行冒烟服务

**Files:**
- Verify: `packages/nexum-surface-adapter`, `packages/nexum-chat-surface`, repository root

- [ ] 从受影响包目录运行 `bun typecheck`。
- [ ] 从仓库根目录运行 `bun run check`。
- [ ] 运行 `bun run dev:surface`，连接真实服务并验证历史排序与分页。
