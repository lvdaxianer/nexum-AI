# 模型容量契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为官方和自定义模型建立统一容量元数据契约，并让自定义模型必须填写总上下文和最大输出。

**Architecture:** Core 定义容量字段、验证和本地预算；Persistence/Server/UI 在自定义模型边界强制完整输入；Integrations 为官方 preset 绑定已核实值。压缩策略读取同一容量字段，公共 API 变化后由代码生成器同步 Client。

**Tech Stack:** TypeScript、Bun test、Solid UI、Nexum Core/Protocol/Server/Integrations、OpenSpec。

---

## 文件地图

- `packages/nexum-core/src/model.ts`、`model-config.ts`、`model-adapter.ts`：公共容量类型、配置输入和 preset 校验。
- `packages/nexum-core/src/context-tokens.ts`：80% 压缩阈值、8K fallback、输出预算和 watermark 辅助函数。
- `packages/nexum-persistence/src/model-config.ts`：自定义模型最终校验、容量持久化和 legacy 读取。
- `packages/nexum-server/src/index.ts`、`packages/nexum-protocol/src/index.ts`：HTTP 入参/响应和公共类型。
- `packages/nexum-integrations/src/model-adapters/provider-profiles.ts`、`model-runtime.ts`：官方容量资料和端口传递。
- `packages/nexum-test/src/main.tsx`：自定义任务模型/视觉模型的必填输入与错误聚焦。
- 对应 `test/` 文件：先写失败测试，再写实现。

### Task 1: Core 容量契约与压缩策略

**Files:**
- Modify: `packages/nexum-core/src/model.ts`
- Modify: `packages/nexum-core/src/model-config.ts`
- Modify: `packages/nexum-core/src/model-adapter.ts`
- Modify: `packages/nexum-core/src/context-tokens.ts`
- Test: `packages/nexum-core/test/model-adapter-registry.test.ts`
- Test: `packages/nexum-core/test/context-token-standard.test.ts`

- [x] 写测试：容量必须是正整数、最大输出不超过上下文；阈值改为 80%/8K fallback。
- [x] 运行 Core 定向测试确认边界，并完成实现。
- [x] 实现共享校验与常量，避免 adapter/persistence 各自采用不同规则。
- [x] 增加本地 `resolveNexumOutputTokenBudget`，只做数值计算，不进行 HTTP 调用。
- [x] 增加压缩 watermark 状态或等价的最近压缩准入规则，并保留 force recovery。
- [x] 重新运行定向测试，确认通过。

### Task 2: Persistence、Server、Protocol 公共契约

**Files:**
- Modify: `packages/nexum-core/src/model-config.ts`
- Modify: `packages/nexum-persistence/src/model-config.ts`
- Modify: `packages/nexum-server/src/index.ts`
- Modify: `packages/nexum-protocol/src/index.ts`
- Test: `packages/nexum-persistence/test/model-config.test.ts`
- Test: `packages/nexum-server/test/provider-catalog-api.test.ts`

- [x] 写测试：Server 自定义模型缺容量、Persistence 非法/超界字段和完整容量 round-trip；错误时旧配置不变。
- [x] 运行 Persistence/Server 定向测试确认边界并完成实现。
- [x] 在 Server 入参边界校验自定义容量；官方 preset 允许缺失最大输出。
- [x] 让配置、定义、快照和 catalog 保留容量字段，并对旧 v1/v2 文件只读兼容。
- [x] 运行定向测试确认通过。
- [x] 检查客户端类型链路；仓库实际为 `packages/nexum-client` 且没有 `generate` 脚本，已通过根目录 `bun run check` 验证直接引用 Protocol 类型。

### Task 3: Official Integrations metadata

**Files:**
- Modify: `packages/nexum-integrations/src/model-adapters/provider-profiles.ts`
- Modify: `packages/nexum-integrations/src/model-runtime.ts`
- Test: `packages/nexum-integrations/test/official-adapters.test.ts`
- Test: `packages/nexum-integrations/test/provider-catalog.test.ts`

- [x] 写测试：50 个官方 preset 的身份不变，已核实模型返回容量，未核实 max output 保持缺失。
- [x] 运行 Integration 定向测试确认边界并完成实现。
- [x] 为 DeepSeek/OpenAI/Anthropic/Qwen/GLM/Gemini 等已核实模型绑定官方数值；不为未核实数据猜值。
- [x] 确保 preset override 和 runtime snapshot 不丢容量。
- [x] 运行定向测试确认通过。

### Task 4: Custom model UI

**Files:**
- Modify: `packages/nexum-test/src/main.tsx`
- Modify: `packages/nexum-test/src/model-form-controls.tsx`（仅在复用控件需要时）
- Test: 现有 `packages/nexum-test/test/` 相关 UI smoke 测试

- [x] 普通自定义模型与视觉自定义模型均显示两个必填容量字段。
- [x] 增加整数输入、字段级错误、提交前阻断和错误聚焦；官方 preset 字段只读展示。
- [x] 保存时把容量字段送入 update/upsert。
- [x] 运行 UI 定向测试和类型检查。

### Task 5: Verification and closeout

- [x] 运行各受影响包定向测试。
- [x] 运行 `bun run check`（根目录只做 check，不从根目录跑测试）。
- [x] 执行当前 CLI 对应的 `openspec validate --strict model-capacity-contract` 并通过；当前 CLI 没有 `verify` 子命令。
- [x] 运行 code-review-spec 并处理问题。
- [x] 标记 tasks 完成，提交 conventional commit 前再次检查根目录无关改动仍在；合并到 `develop` 留给仓库维护者。
- [ ] 同步并归档 OpenSpec change（提交完成后执行）。
