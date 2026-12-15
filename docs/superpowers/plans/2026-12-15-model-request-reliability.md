# 模型请求可靠性优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让长会话模型请求在发生连接失败或请求过大时能够暴露真实原因、在发送前主动控制上下文，并在失败重试时使用更小的请求。

**Architecture:** 先在 Chat Completions 适配器保留脱敏的传输诊断，再由 Core 在模型调用前根据真实模型容量和可配置的请求预算触发压缩。重试策略不再原样重发失败请求，而是通过回调让 Coding Loop 在第一次可重试失败后压缩上下文，再按原有退避策略重试。工具结果治理先以指标为门槛：只有确认工具结果占比是主要来源后，才增加独立的结果截断/外置存储机制。

**Tech Stack:** Bun test、TypeScript、Nexum Core `ModelPort`/`NexumModelError`、Chat Completions SSE、现有 `ContextCompactionPort`。

## 执行状态（2026-12-15）

已完成：

- 适配器传输诊断：fetch/SSE 阶段、异常类型、请求字节数、Provider request-id，并通过事件安全暴露有限诊断字段。
- 请求预算：Core、Application、Server runtime 透传，以及 `NEXUM_MODEL_REQUEST_TOKEN_BUDGET` 本地调试入口。
- 自适应重试：第一次无输出的可重试失败会先压缩当前模型可见 Prompt，再按原有退避策略重试。
- 工具结果预算：只限制模型可见副本，durable history 保留完整工具结果；覆盖总预算、单条预算和稀疏工具历史。
- 验证：受影响包测试、根目录 `bun run check` 和 `git diff --check` 已执行。

已知验证边界：

- `packages/nexum-server/test/server.test.ts` 有 1 个既有基线测试失败（allow-once permission 场景的第二次请求包含既有 `<skill_catalog>` 差异）；本次 diff 未修改该测试或相关权限逻辑，且服务端 typecheck 通过。
- 尚未修改 Protocol/Server `HttpApi`，因此没有生成客户端文件；当前诊断已随现有事件详情进入 UI，不需要新增 API 字段。

---

## 当前基线与范围

- 现场 Session 的最终请求估算约 117,793 tokens，包含 1,224 条消息、55,996 tokens 工具调用和 36,405 tokens 工具结果。
- 当前 `chat-completions.ts` 在初始 `fetch` 和 SSE `reader.read()` 失败时丢弃原始异常，只留下 `network_error`。
- 当前 Core 默认对 `network_error` 自动重试两次，重试之间不会改变 prompt。
- `createNexumModelSnapshotPort` 已将 `contextWindow`/`maxOutputTokens` 固化到 Session snapshot；Core 现在优先使用该快照，再结合独立 request budget 计算压缩阈值。
- 本计划第一阶段不改公开 HTTP API，不修改生成客户端文件；如果后续要把诊断字段发送到浏览器，则必须单独走 Protocol/Server API 变更，并在 `packages/client` 执行 `bun run generate`。

## 文件地图

### 第一阶段必改

- Modify: `packages/nexum-core/src/model.ts` — 扩展不含凭据的模型错误诊断字段。
- Modify: `packages/nexum-integrations/src/chat-completions.ts` — 记录请求大小、传输阶段、原始异常类型和上游 request-id；保持错误正文脱敏。
- Verify: `packages/nexum-application/src/index.ts` — 确认新 Session snapshot 已携带模型容量元数据。
- Modify: `packages/nexum-core/src/index.ts` — 增加请求预算、发送前压缩和压缩后重试的编排。
- Modify: `packages/nexum-application/src/index.ts` — 将请求预算传递给 Coding Loop。
- Modify: `packages/nexum-server/src/index.ts` — 将请求预算从 server runtime 选项传递给 Core。
- Modify: `packages/nexum-test/src/dev.ts` — 增加本地可调请求预算环境变量，便于复现和压测。

### 第一阶段测试

- Modify: `packages/nexum-integrations/test/chat-completions.test.ts` — 覆盖 fetch 失败、SSE 读取失败、响应 request-id 和请求大小诊断。
- Verify: `packages/nexum-application/test/runtime.test.ts` — 覆盖 Session snapshot 保留容量元数据。
- Modify: `packages/nexum-core/test/context-compaction.test.ts` — 覆盖请求预算提前压缩。
- Modify: `packages/nexum-core/test/coding-loop.test.ts` — 覆盖第一次可重试失败后压缩，再用新 prompt 重试。

### 条件性第二阶段

- Modify: `packages/nexum-core/src/index.ts` 或新增 `packages/nexum-core/src/tool-result-budget.ts` — 仅在第一阶段指标确认工具结果是主要占用后，集中实现工具结果预算与摘要引用。
- Modify: 对应 Core 测试文件 — 覆盖保留 durable history、只缩小模型可见 prompt 的行为。

---

## Task 1: 建立失败场景和诊断契约

**Files:**
- Modify: `packages/nexum-core/src/model.ts`
- Modify: `packages/nexum-integrations/test/chat-completions.test.ts`

- [ ] **Step 1: 先写错误诊断的失败测试**

在 `chat-completions.test.ts` 增加两个测试：

```ts
test("preserves safe transport diagnostics when fetch rejects", async () => {
  const model = createModelWithFetch(async () => { throw new TypeError("fetch failed") })
  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "network_error",
    details: { phase: "fetch", errorName: "TypeError" },
  })
})

test("preserves safe transport diagnostics when the SSE reader rejects", async () => {
  const model = createModelWithFetch(async () => createRejectingEventStreamResponse())
  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "network_error",
    details: { phase: "stream", errorName: "TypeError" },
  })
})
```

测试辅助函数放在测试文件底部，仅负责创建配置、调用 async generator 和收集结果，不复制生产逻辑。

- [ ] **Step 2: 扩展安全错误字段**

在 `NexumModelErrorDetails` 中增加可选字段，全部限制为诊断元数据，不允许放入 URL query、Authorization、prompt 或响应全文：

```ts
readonly phase?: "fetch" | "response" | "stream"
readonly errorName?: string
readonly requestBytes?: number
readonly providerRequestID?: string
```

- [ ] **Step 3: 运行 focused test 确认实现前失败**

运行：

```bash
cd packages/nexum-integrations
bun test test/chat-completions.test.ts
```

预期：新增断言失败，现有测试保持通过。

- [ ] **Step 4: 提交第一阶段契约**

```bash
git add packages/nexum-core/src/model.ts packages/nexum-integrations/test/chat-completions.test.ts
git commit -m "test(core): define model transport diagnostics"
```

## Task 2: 在 Chat Completions 适配器保留真实传输原因

**Files:**
- Modify: `packages/nexum-integrations/src/chat-completions.ts`
- Modify: `packages/nexum-integrations/test/chat-completions.test.ts`

- [ ] **Step 1: 在发送前只序列化一次请求体**

将 `JSON.stringify(createChatCompletionBody(...))` 提前保存为局部变量，并使用 `new TextEncoder().encode(body).byteLength` 记录请求大小；后续 fetch 使用同一个字符串，避免诊断值和实际发送内容不一致。

- [ ] **Step 2: 为 fetch 异常保留脱敏 cause**

把空 `catch` 改为捕获 `error`，只提取 `error.name` 和有限长度的安全错误分类；保留现有取消请求到 `timeout` 的判断。最终仍抛出 `NexumModelError("network_error", ...)`，但附加 `phase: "fetch"`、`errorName` 和 `requestBytes`。

- [ ] **Step 3: 读取上游 request-id**

从响应头按顺序读取 `x-request-id`、`x-oneapi-request-id`、`request-id`，只保存值本身并限制长度；不要把完整响应头或鉴权信息放入错误详情。

- [ ] **Step 4: 为 SSE reader 异常区分 stream 阶段**

保留现有取消逻辑，把 reader 的异常转换为 `phase: "stream"`，附带 `errorName`。正常 HTTP 错误仍沿用已有的 `authentication_failed`、`context_overflow`、`rate_limited`、`upstream_error` 分类，不改已有语义。

- [ ] **Step 5: 增加 request-id 和请求大小测试**

让测试 fetch 返回带 `x-request-id` 的 Response，并断言异常 details 包含 request-id；让 fetch 返回一个 reader 在第二次 `read()` reject 的 SSE Response，并断言 phase 是 `stream`。测试中不得使用真实凭据或真实网络。

- [ ] **Step 6: 运行适配器测试和类型检查**

```bash
cd packages/nexum-integrations
bun test test/chat-completions.test.ts test/context-token-estimator.test.ts
bun typecheck
```

预期：所有 focused tests 和 typecheck 通过；诊断字段不包含 Authorization、credential 或 prompt 正文。

- [ ] **Step 7: 提交适配器诊断**

```bash
git add packages/nexum-integrations/src/chat-completions.ts packages/nexum-integrations/test/chat-completions.test.ts
git commit -m "fix(integrations): preserve model transport diagnostics"
```

## Task 3: 使用 Session 容量并增加保守请求预算

**Files:**
- Verify: `packages/nexum-application/src/index.ts`
- Verify: `packages/nexum-application/test/runtime.test.ts`
- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-core/test/context-compaction.test.ts`
- Modify: `packages/nexum-server/src/index.ts`
- Modify: `packages/nexum-test/src/dev.ts`

- [ ] **Step 1: 验证 Session snapshot 容量测试**

使用现有 Runtime 测试验证模型配置捕获的 Session snapshot 包含 `contextWindow` 和 `maxOutputTokens`。该能力已经由 `createNexumModelSnapshotPort` 提供，不重复在同步 configured `ModelPort` wrapper 上添加无法同步读取配置的容量字段。

- [ ] **Step 2: 确认 Core 优先使用 Session snapshot 容量**

在 `normalizeCompactionThreshold` 中确认容量来源顺序为 `ModelPort`，其次是 Session snapshot，最后才是 Core fallback：

```ts
resolveNexumCompactionThreshold({
  contextWindow: options.model.contextWindow ?? modelSnapshot?.contextWindow,
  maxOutputTokens: options.model.maxOutputTokens ?? modelSnapshot?.maxOutputTokens,
})
```

实际实现应避免重复解析配置；先取得 definition/config，再复用已有 `createConfiguredPreset`。

- [ ] **Step 3: 增加独立的 request context budget 选项**

在 `NexumCodingLoopOptions` 增加 `requestContextBudget?: number`，语义是“发送给上游的输入 token 安全上限”，区别于模型官方 `contextWindow`。`normalizeCompactionThreshold` 使用二者的较小值：显式 `compactionThreshold` 仍拥有最高优先级；否则在模型容量阈值和 request budget 都存在时取较小者。

无效、非正整数预算按未配置处理；不能把预算直接当作模型官方上下文窗口写回 Session snapshot。

- [ ] **Step 4: 让 server runtime 透传预算**

在 `packages/nexum-server/src/index.ts` 的 runtime options 增加同名字段，并在创建 Coding Loop 的 options 中只在有值时传递。不要改 HTTP endpoint；这是 server 内部 runtime 配置。

- [ ] **Step 5: 增加本地环境变量**

在 `packages/nexum-test/src/dev.ts` 解析 `NEXUM_MODEL_REQUEST_TOKEN_BUDGET`：非有限、非正数或小数按未配置处理；有效值向下取整，并传入 SQLite/Postgres runtime。默认不改变现有行为，先通过环境变量验证真实上游的安全阈值。

- [ ] **Step 6: 写预算触发压缩测试**

在 `context-compaction.test.ts` 增加场景：模型 estimator 返回 20,000，模型 context window 为 1,000,000，request budget 为 10,000；断言第一次模型调用前发布 `context.compaction.started`，且 compactor 收到原始消息。另测 `requestContextBudget` 未配置时保留原有模型容量阈值行为。

- [ ] **Step 7: 运行 Core、Integration 和 Server focused tests**

```bash
cd packages/nexum-integrations
bun test test/model-runtime.test.ts
cd ../nexum-core
bun test test/context-compaction.test.ts
cd ../nexum-server
bun test test/server.test.ts
```

预期：容量传递、模型容量阈值、请求预算阈值和既有 server 行为全部通过。

实际：Core、Integration 和 Server typecheck 通过；Server 全量测试有 1 个既有 allow-once permission 基线失败，详见本计划的“执行状态”。

- [ ] **Step 8: 提交容量和预算支持**

```bash
git add packages/nexum-application/src/index.ts packages/nexum-core/src/index.ts packages/nexum-core/test/context-compaction.test.ts packages/nexum-server/src/index.ts packages/nexum-test/src/dev.ts
git commit -m "fix(core): enforce model request context budgets"
```

## Task 4: 第一次可重试失败时压缩，再重试

**Files:**
- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-core/test/coding-loop.test.ts`

- [ ] **Step 1: 写失败测试**

构造一个模型：第一次收到包含历史消息的 prompt 时抛出 `NexumModelError("network_error", ...)`，第二次只有在 prompt 内容缩小后才返回 `completed`。配置 `contextCompaction` 和 `maxModelRetries: 1`，断言：

```ts
expect(result.status).toBe("completed")
expect(compactCalls).toBe(1)
expect(modelPrompts[1].messages.length).toBeLessThan(modelPrompts[0].messages.length)
expect(events.map((event) => event.type)).toContain("model.retry")
```

- [ ] **Step 2: 把 retry loop 改成读取当前 prompt**

将 `promptWithRetry` 从接收固定 `ModelPrompt` 改为接收 `getPrompt: () => ModelPrompt` 和可选 `beforeRetry(error): Promise<void>`。每次 attempt 都从 `getPrompt()` 取得最新 prompt，保证压缩后的消息真正进入下一次请求。

- [ ] **Step 3: 在第一次无输出的可重试失败前触发一次压缩**

只对 `network_error`、`timeout`、`upstream_error`、`rate_limited`、`unavailable` 进入 retry callback；只有尚未产生模型可见输出、上下文估算超过 request budget 且存在 `ContextCompactionPort` 时才压缩。压缩成功后更新 canonical history、持久化并重建临时上下文；压缩失败则保留原始模型错误，不递归重试压缩。

- [ ] **Step 4: 保持错误分类和退避语义**

不改变已有 `maxModelRetries`、`Retry-After`、指数退避和取消行为。`401/403`、`413/context_overflow`、`invalid_request` 不进入普通 retry；已经 yield 文本或 reasoning 后的失败继续直接失败，避免重复执行半个模型响应。

- [ ] **Step 5: 运行 retry 和 lifecycle 测试**

```bash
cd packages/nexum-core
bun test test/coding-loop.test.ts test/run-lifecycle.test.ts test/context-compaction.test.ts
bun typecheck
```

预期：新测试验证“失败后 prompt 变小”，既有取消、重试、超时和压缩失败测试不回归。

- [ ] **Step 6: 提交自适应重试**

```bash
git add packages/nexum-core/src/index.ts packages/nexum-core/test/coding-loop.test.ts
git commit -m "fix(core): compact model prompts before retry"
```

## Task 5: 基于真实指标决定是否治理工具结果

**Gate:** 只有线上/本地失败样本显示 `toolResults` 或单个工具输出占据请求预算主要比例时才执行此任务；否则保留当前 durable history 和 compaction 逻辑，避免过早截断有效上下文。

**Files:**
- Modify: `packages/nexum-core/src/index.ts` or Create: `packages/nexum-core/src/tool-result-budget.ts`
- Modify: `packages/nexum-core/test/coding-loop.test.ts`

- [ ] **Step 1: 先增加分项指标**

确保 `run.usage` 和 `context.compaction.started` 记录 `messages`、`toolCalls`、`toolResults`、`tools` 的 token 分项和占比；不记录原文。用现场数据判断是否需要结果治理。

- [ ] **Step 2: 写 durable history 与 model prompt 分离测试**

准备一个超大工具结果，断言：Session 持久化仍保存完整结果；发送给模型的 prompt 使用受限内容；压缩摘要和工具 call/result 的配对关系仍然有效。

- [ ] **Step 3: 实现可配置的工具结果预算**

默认不截断。开启预算后，对单个结果和总结果分别限制 token：保留开头和结尾，中间替换为明确的省略标记，并附带原始长度；完整内容保存在已有文件/artifact 能力中时只向模型提供引用。不能静默丢弃工具结果，也不能破坏 tool call ID 配对。

- [ ] **Step 4: 覆盖普通文本、JSON、失败结果和重复重试**

测试截断结果可被序列化为 Chat Completions tool message，失败工具结果仍保留错误信息，重复 retry 不会多次截断或污染 durable history。

- [ ] **Step 5: 运行 Core 测试并提交**

```bash
cd packages/nexum-core
bun test test/coding-loop.test.ts test/context-compaction.test.ts
bun typecheck
git add packages/nexum-core/src packages/nexum-core/test
git commit -m "feat(core): budget model-visible tool results"
```

## Task 6: 端到端验证与发布门槛

- [ ] **Step 1: 运行受影响包测试**

```bash
cd packages/nexum-integrations && bun test
cd ../nexum-core && bun test
cd ../nexum-server && bun test
```

测试必须从包目录执行，不能从仓库根目录直接运行测试。

- [ ] **Step 2: 运行完整检查**

```bash
cd /Users/lvdaxianer/workspace/my/project/nexum-ai
bun run check
```

- [ ] **Step 3: 使用真实配置做三组手工验证**

1. 短 prompt：确认模型正常返回。
2. 长历史 + `NEXUM_MODEL_REQUEST_TOKEN_BUDGET`：确认发送前出现压缩事件。
3. 人为让上游连接中断：确认错误中能看到 `phase`、请求大小和脱敏的底层错误名，且不会泄露 credential/prompt。

- [ ] **Step 4: 验证失败恢复体验**

确认第一次网络失败后，UI 显示“正在压缩上下文后重试”或等价状态；若压缩和重试都失败，用户仍可继续执行，不会重复执行已经完成的工具调用。

- [ ] **Step 5: 检查 API 影响**

如果只使用内部 runtime options 和已有错误事件，不需要生成客户端。如果为了 UI 展示诊断详情而修改 Protocol 或 Server `HttpApi`，必须：

```bash
cd packages/client
bun run generate
```

之后补充对应 Protocol 测试、客户端类型检查，并确认没有手工编辑生成文件。

- [ ] **Step 6: 完成总体验证后提交**

```bash
git status --short
git diff origin/develop --stat
```

确认没有 `.changeset` 文件，提交信息使用 conventional commit，目标分支保持 `develop`。

## 方案自检

- 观测优先：先记录真实错误，再决定工具结果是否需要截断。
- 正确性：只压缩模型可见上下文，不删除 durable history，不重复执行已完成工具。
- 安全性：诊断字段不包含凭据、完整 prompt 或完整响应正文。
- 兼容性：默认不改变现有重试次数和模型容量；request budget 未配置时保持旧行为。
- 可回滚性：每个任务独立提交，失败时可只回退诊断、预算或自适应重试其中一层。
