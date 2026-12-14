# Protocol Context Token Standard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立协议中立、可扩展且可校准的完整上下文 token 标准，让压缩触发基于模型实际可见的请求内容，而不是 demo 中的字符数估算。

**Architecture:** Core 定义统一的 `ModelPrompt -> NexumContextTokenEstimate` 能力协议和压缩准入策略；每个模型协议复用自己的请求序列化逻辑计算消息、工具、附件和协议开销；Provider/model 只负责提供可嵌入本地代码或本地词表的 tokenizer、上下文窗口和输出预留信息。所有计算必须本地完成，禁止为了计数调用 Provider 的 HTTP 接口。应用层只负责装配能力与默认策略，不再实现 token 计算。

**Tech Stack:** TypeScript、Bun test、Nexum Core ports、Nexum model protocols、Chat Completions / Responses / Messages adapters、现有 Session event stream。

---

## 设计结论

### 标准边界

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| `packages/nexum-core` | 定义 token 估算输入/输出、来源、置信度、分项统计、压缩阈值判断 | Provider 私有 tokenizer、HTTP JSON 形状 |
| `packages/nexum-integrations` | 将标准 `ModelPrompt` 序列化为各协议真实请求，并按协议计算开销 | Session 压缩摘要、UI 状态 |
| Provider/model profile | 选择本地 tokenizer 或本地 tokenization 规则，声明 `contextWindow` 和 `maxOutputTokens`，无法精确时回退保守估算 | Core 调度、Session 历史、远程计数请求 |
| `packages/nexum-application` | 组装已配置的 `ModelPort`、默认压缩端口和策略 | 字符数/token 算法 |
| `packages/nexum-test` | 演示默认值和端到端验证 | 另造一套 token 估算器 |

### “完整上下文”的定义

估算对象必须是即将发送给模型的 `ModelPrompt`，并覆盖：

1. 所有会被协议序列化的 system、user、assistant、reasoning、tool-call、tool-result 内容。
2. `ModelPrompt.tools` 中的工具名称、描述、参数 schema 和 `toolChoice`。
3. 文本附件摘要和图片附件；图片不能按 base64 字符长度计数，而要走协议/model 的图片 token 规则或保守估算。
4. 协议的 role、字段、JSON 转义和请求包 framing 开销。
5. 当前请求实际使用的临时产品上下文、skill、项目上下文；它们可以不写入压缩后的持久历史，但不能从本次 token 预算中删除。

以下内容不属于模型上下文，不计入 token：UI 的“思考中/压缩中”文案、事件 JSON、SSE framing、网络日志、未发送的原始 base64 文本副本。

### 计数结果

Core 公开的结果至少包含：

```ts
export type NexumContextTokenSource = "provider" | "protocol" | "heuristic"
export type NexumContextTokenConfidence = "exact" | "conservative" | "approximate"
export type NexumContextTokenPart =
  | "system"
  | "user"
  | "assistant"
  | "reasoning"
  | "tool-call"
  | "tool-result"
  | "tool-definition"
  | "attachment"
  | "protocol-overhead"

export interface NexumContextTokenEstimate {
  readonly inputTokens: number
  readonly source: NexumContextTokenSource
  readonly confidence: NexumContextTokenConfidence
  readonly breakdown: Readonly<Partial<Record<NexumContextTokenPart, number>>>
  readonly contextWindow?: number
  readonly reservedOutputTokens?: number
}

export interface NexumContextTokenEstimator {
  readonly estimate: (input: ModelPrompt) => NexumContextTokenEstimate
}
```

`inputTokens` 是压缩判断的唯一主值；`breakdown` 用于诊断“为什么达到 3000”；`source` 和 `confidence` 防止把启发式结果伪装成精确 tokenizer 结果。Estimator 不得发起网络请求、读取 API credential 或等待 Provider 响应。

### 默认策略

- 内部演示默认阈值仍为 `3000`，含义是完整模型输入估算达到或超过 3000 token 后，在下一次模型调用前触发压缩。
- `0` 或非法环境变量仍表示显式关闭演示压缩；没有配置时默认开启。
- `compactionThreshold` 仍是显式覆盖值，不把“模型上下文窗口”与“主动压缩阈值”混为一谈。
- 当没有协议 estimator 时，Core 使用统一的保守 fallback，并将 `source` 标记为 `heuristic`；不能因为缺少精确 tokenizer 而静默跳过压缩。
- Provider 返回的 `promptTokens` 仅用于完成请求后的校准和遥测，不能反向阻塞发送前的压缩判断，也不能被包装成发送前的计数接口。
- 官网只公开 tokenizer、词表或离线计算规则时，可以将其作为本地实现或打包资源；官网只公开 `count_tokens`/`countTokens` HTTP 接口时，禁止调用该接口，必须使用本地协议算法。

## 文件地图

### 新增文件

- `packages/nexum-core/src/context-tokens.ts`：Core 的 token 标准类型、fallback 估算器和结果校验。
- `packages/nexum-integrations/src/model-adapters/context-token-estimator.ts`：协议序列化结果到 token 分项的本地计数工具；不发起网络请求，不放远程 Provider 调用。
- `packages/nexum-integrations/test/context-token-estimator.test.ts`：跨协议公共 token 计数行为和完整字段覆盖测试。
- `docs/superpowers/plans/2026-12-14-protocol-context-token-standard.md`：本计划。

### 修改文件

- `packages/nexum-core/src/context.ts`：让 `ContextCompactionPort` 只负责摘要和最近消息，不再负责估算。
- `packages/nexum-core/src/index.ts`：公开标准类型，扩展 `ModelPort` 能力，改造压缩准入为完整 `ModelPrompt` 估算。
- `packages/nexum-core/src/model-protocol.ts`：为协议注册契约增加可选的 context token estimator 能力。
- `packages/nexum-core/src/model-adapter.ts`：保证官方 adapter 和自定义 adapter 透传 token estimator。
- `packages/nexum-core/src/model.ts`：补充 model descriptor 中 tokenizer/context-window 能力所需的标准字段，保持未知字段可选。
- `packages/nexum-core/test/context-compaction.test.ts`：验证默认 estimator、阈值边界、完整 prompt 和压缩事件。
- `packages/nexum-core/test/coding-loop.test.ts`：验证工具 schema、tool result、临时 system context 参与判断。
- `packages/nexum-core/test/model-protocol.test.ts`：验证协议能力注册和缺失能力 fallback。
- `packages/nexum-integrations/src/chat-completions.ts`：复用 Chat Completions 请求序列化实现 token estimator。
- `packages/nexum-integrations/src/model-adapters/responses.ts`：复用 Responses input 序列化实现 token estimator。
- `packages/nexum-integrations/src/messages.ts`：复用 Messages content/tool-use 序列化实现 token estimator。
- `packages/nexum-integrations/src/model-runtime.ts`：在动态解析模型端口时透传 estimator，并保留配置快照校验。
- `packages/nexum-integrations/test/chat-completions.test.ts`：验证消息、reasoning、tool call、tool schema 和图片输入。
- `packages/nexum-integrations/test/responses.test.ts`：验证 output text、reasoning summary、function call/output 和图片输入。
- `packages/nexum-integrations/test/messages.test.ts`：验证 Messages 的文本块、thinking、tool_use、tool_result 和图片输入。
- `packages/nexum-application/src/index.ts`：移除仅用于遥测的重复字符估算，使用 ModelPort 标准能力和 fallback。
- `packages/nexum-application/test/runtime.test.ts`：验证配置模型端口保留 token estimator 能力。
- `packages/nexum-test/src/dev.ts`：删除 `estimateCompactionTokens`，使用标准模型能力；保留默认阈值 3000。
- `packages/nexum-test/test/compaction-config.test.ts`：补充默认开启和显式关闭契约。
- `packages/nexum-protocol/src/index.ts`：只有在决定将分项/source 暴露为公共 HTTP/event 字段时才修改；若修改必须重新生成 client。
- `packages/client`：只有在公共 Protocol/Server `HttpApi` 变化时由 `bun run generate` 生成，禁止手改生成文件。

## 实施步骤

### Task 1: 定义 Core token 标准和 compaction port 边界

**Files:**
- Create: `packages/nexum-core/src/context-tokens.ts`
- Modify: `packages/nexum-core/src/context.ts`
- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-core/src/model-protocol.ts`
- Test: `packages/nexum-core/test/context-token-standard.test.ts`
- Test: `packages/nexum-core/test/capability-contract.test.ts`

- [ ] **Step 1: 写失败测试，锁定公开标准。**

测试构造包含 system、中文 user、assistant reasoning、tool call、tool result、tool definition 和图片附件的 `ModelPrompt`，断言结果有非负 `inputTokens`、完整 breakdown、`source`/`confidence`，并断言 `ContextCompactionPort` 不再要求 `estimate`。

```ts
const estimate = estimateContextTokens({
  sessionID: "session-1",
  text: "继续",
  messages: [
    { role: "system", content: "system" },
    { role: "user", content: "你好" },
    { role: "assistant", reasoningContent: "先分析", toolCalls: [{ id: "call-1", name: "read", input: { path: "a.ts" } }] },
    { role: "tool", toolCallID: "call-1", content: "file content" },
  ],
  tools: [{ name: "read", description: "读取文件", parameters: { type: "object", properties: { path: { type: "string" } } } }],
  attachments: [{ name: "a.png", mime: "image/png", base64: "encoded" }],
})

expect(estimate.inputTokens).toBeGreaterThan(0)
expect(estimate.breakdown["reasoning"]).toBeGreaterThan(0)
expect(estimate.breakdown["tool-call"]).toBeGreaterThan(0)
expect(estimate.breakdown["tool-definition"]).toBeGreaterThan(0)
expect(estimate.source).toBe("heuristic")
```

- [ ] **Step 2: 运行 Core 定向测试，确认接口尚不存在而失败。**

Run: `cd packages/nexum-core && bun test test/context-token-standard.test.ts`

Expected: FAIL because `context-tokens.ts` and the new estimator contract are not implemented.

- [ ] **Step 3: 实现最小 Core 标准。**

在 `context-tokens.ts` 中定义上面的公开类型，并实现同步的 `estimateContextTokens(input)`：递归统计所有模型可见字符串和 JSON 结构；CJK/非 ASCII 使用现有按 code point 的保守单位；工具 schema、tool call input、reasoning、attachment metadata 和 protocol overhead 分项记录；base64 内容不按原始长度计数。所有结果取 `Math.max(0, Math.ceil(...))`，并返回 `source: "heuristic"`、`confidence: "conservative"`。该函数不得包含 `fetch`、SDK client、网络重试或 credential 读取。

将 `ContextCompactionPort` 改为只包含：

```ts
export interface ContextCompactionPort {
  readonly compact: (input: {
    readonly messages: readonly ModelMessage[]
    readonly keepRecent: number
  }) => Promise<ContextCompactionResult>
}
```

在 `ModelPort` 增加可选能力：

```ts
readonly estimateContextTokens?: NexumContextTokenEstimator["estimate"]
```

在 `NexumModelProtocol` 增加可选的同名标准工厂或等价 capability，并由 `index.ts` 统一导出 Core 类型。该 capability 必须是本地纯计算：允许读取已加载的本地 tokenizer/词表，不允许 fetch、`count_tokens`、`countTokens` 或任何远程预检。

在 `NexumModelProtocol` 增加可选的同名标准工厂或等价 capability，并由 `index.ts` 统一导出 Core 类型。

- [ ] **Step 4: 运行测试并修复所有现有 ContextCompactionPort 构造。**

Run: `cd packages/nexum-core && bun test test/context-token-standard.test.ts test/capability-contract.test.ts test/context-compaction.test.ts`

Expected: 新标准测试 PASS；旧测试只需删除测试 double 上的 `estimate` 字段，不改变压缩摘要行为。

- [ ] **Step 5: 提交独立契约变更。**

```bash
git add packages/nexum-core/src/context-tokens.ts packages/nexum-core/src/context.ts packages/nexum-core/src/index.ts packages/nexum-core/src/model-protocol.ts packages/nexum-core/test/context-token-standard.test.ts packages/nexum-core/test/capability-contract.test.ts
git commit -m "feat(core): 定义上下文 token 标准"
```

### Task 2: 将压缩准入改为完整 ModelPrompt，并保持默认主动压缩

**Files:**
- Modify: `packages/nexum-core/src/index.ts: createNexumCodingLoop, compactMessagesIfNeeded`
- Modify: `packages/nexum-application/src/index.ts`
- Modify: `packages/nexum-core/test/context-compaction.test.ts`
- Modify: `packages/nexum-core/test/coding-loop.test.ts`
- Modify: `packages/nexum-test/src/dev.ts`
- Modify: `packages/nexum-test/test/compaction-config.test.ts`

- [ ] **Step 1: 写失败测试，证明旧逻辑漏算工具和临时上下文。**

添加两个边界测试：

1. 只有工具 schema 很大时，`inputTokens >= threshold`，必须发布 `context.compaction.started`。
2. 产品 system context 不进入压缩摘要的 `messages`，但它仍进入 estimator 的完整 prompt 统计。

测试 estimator double 记录收到的 `ModelPrompt`，断言它包含 `messages`、`tools`、`modelSnapshot` 和临时 system messages，而不是只收到一组裸消息。

- [ ] **Step 2: 运行失败测试。**

Run: `cd packages/nexum-core && bun test test/context-compaction.test.ts test/coding-loop.test.ts`

Expected: FAIL，因为现有 `compactMessagesIfNeeded` 只调用 `compaction.estimate(compactableMessages)`，并且工具定义尚未纳入压缩前估算。

- [ ] **Step 3: 重排模型步骤并实现 Core 准入。**

在每次模型调用前先完成临时上下文注入和 `resolveToolDefinitions()`，再组装完整 `ModelPrompt`。`compactMessagesIfNeeded` 接收该 prompt 和待压缩消息，调用顺序为：

```ts
const estimate = options.model.estimateContextTokens ?? estimateContextTokens
const estimateInput = { ...prompt, messages: compactableMessages }
const tokenEstimate = await estimate(estimateInput)
if (!force && threshold !== undefined && tokenEstimate.inputTokens < threshold) {
  return { messages: [...messages], compacted: false }
}
await publish("context.compaction.started", {
  estimatedTokens: tokenEstimate.inputTokens,
  tokenSource: tokenEstimate.source,
  tokenConfidence: tokenEstimate.confidence,
  tokenBreakdown: tokenEstimate.breakdown,
  ...(force ? { reason: "context_overflow" } : {}),
})
```

`ContextCompactionPort` 只接收 `compactableMessages`；压缩完成后重新注入临时 context、工具定义和 prompt，再发送模型请求。若 ModelPort 没有 estimator，调用 Core fallback，绝不跳过阈值判断。

保留 `NexumCodingLoopOptions.estimateContextTokens` 作为兼容的遥测 fallback，并标记为 deprecated；新压缩逻辑不再读取它。`run.usage.contextTokens` 改为记录最后一次完整 prompt 的 `inputTokens`，而不是另算一套字符估算。

- [ ] **Step 4: 删除 demo 的字符估算器并保留 3000 默认值。**

`packages/nexum-test/src/dev.ts` 删除 `ModelMessage` 导入和 `estimateCompactionTokens`，`ContextCompactionPort` 只提供 `compact`。`resolveCompactionThreshold(undefined)` 仍返回 `3000`；显式 `0`、负数和非数字仍返回 `undefined`。默认 runtime 通过已配置 ModelPort 的 estimator 或 Core fallback 触发压缩。

- [ ] **Step 5: 运行 Core/Application/演示定向测试。**

Run: `cd packages/nexum-core && bun test test/context-compaction.test.ts test/coding-loop.test.ts`

Run: `cd packages/nexum-application && bun test test/runtime.test.ts`

Run: `cd packages/nexum-test && bun test test/compaction-config.test.ts`

Expected: 全部 PASS；阈值等于 3000 时触发，2999 时不触发；`0` 仍关闭主动压缩；压缩失败仍发布 `context.compaction.failed`。

- [ ] **Step 6: 提交压缩准入改造。**

```bash
git add packages/nexum-core/src/index.ts packages/nexum-application/src/index.ts packages/nexum-core/test/context-compaction.test.ts packages/nexum-core/test/coding-loop.test.ts packages/nexum-test/src/dev.ts packages/nexum-test/test/compaction-config.test.ts
git commit -m "fix(core): 按完整模型上下文触发压缩"
```

### Task 3: 为 Chat Completions、Responses、Messages 实现协议级 estimator

**Files:**
- Create: `packages/nexum-integrations/src/model-adapters/context-token-estimator.ts`
- Modify: `packages/nexum-integrations/src/chat-completions.ts`
- Modify: `packages/nexum-integrations/src/model-adapters/responses.ts`
- Modify: `packages/nexum-integrations/src/messages.ts`
- Modify: `packages/nexum-integrations/src/model-runtime.ts`
- Test: `packages/nexum-integrations/test/context-token-estimator.test.ts`
- Modify: `packages/nexum-integrations/test/chat-completions.test.ts`
- Modify: `packages/nexum-integrations/test/responses.test.ts`
- Modify: `packages/nexum-integrations/test/messages.test.ts`

- [ ] **Step 1: 写协议一致性测试。**

对同一份 `ModelPrompt` 分别调用三种协议 estimator，断言：

- 删除 `reasoningContent` 后 reasoning 分项下降；
- 删除 `toolCalls` 后 tool-call 分项下降；
- 删除 `tools` 后 tool-definition 分项下降；
- 添加 tool result 后 tool-result 分项增加；
- 图片 base64 从短字符串变成长字符串时，不能线性按 base64 长度增长；
- 三种协议的总数可以不同，但都必须包含 protocol overhead，并明确 `source`/`confidence`。

- [ ] **Step 2: 运行失败测试。**

Run: `cd packages/nexum-integrations && bun test test/context-token-estimator.test.ts test/chat-completions.test.ts test/responses.test.ts test/messages.test.ts`

Expected: FAIL，因为当前三个协议只有 request serializer，没有标准 estimator capability。

- [ ] **Step 3: 抽取可复用的协议计数 primitive。**

新文件只提供协议无关的本地 primitive，例如 `countSerializedText`、`countSerializedJson`、`countProtocolOverhead`、`countImageAttachment` 和 `mergeTokenBreakdown`。primitive 输入必须是已经由协议 serializer 生成的结构，不重新读取 Core 历史，也不复制一套消息字段判断；primitive 不得调用网络或 Provider SDK。

协议 estimator 必须复用当前 `createChatCompletionBody`、`createResponsesBody`、Messages body builder 的同一序列化函数，避免“发送形状”和“计数形状”分叉。若协议未接入本地 exact tokenizer，返回 `source: "protocol"`、`confidence: "conservative"`。

- [ ] **Step 4: 接入 Chat Completions estimator。**

在 `createChatCompletionsProtocol()` 返回的协议对象中增加 estimator。计数覆盖 `messages`、`reasoning_content`、OpenAI-style `tool_calls`、function definitions、`tool_choice`、图片占位 token 和请求 framing；不把 base64 原文当作普通文本 token。

- [ ] **Step 5: 接入 Responses estimator。**

复用 `serializeMessage` 和 `serializeUserContent`，覆盖 input text、output text、reasoning summary、function call、function call output、tools、`previous_response_id` 和 input image 的协议开销。保留 Responses 特有 item 类型的分项映射。

- [ ] **Step 6: 接入 Messages estimator。**

复用 Messages 的 text/image blocks、thinking、tool_use、tool_result 和 system prompt serializer。DeepSeek reasoning profile 只改变协议/model 规则，不改变 Core 的估算结果结构。

- [ ] **Step 7: 让 configured ModelPort 透传 capability。**

`createNexumConfiguredModelPort` 返回的对象同时转发 `prompt` 和 `estimateContextTokens`。每次 estimator 调用仍按 `modelSnapshot`/当前配置解析模型，不允许为了计数静默切换默认模型；模型配置不存在时返回与 prompt 一致的 `not_configured` 错误或走 Core fallback，二者选一并在测试中固定。

- [ ] **Step 8: 运行协议测试并提交。**

Run: `cd packages/nexum-integrations && bun test test/context-token-estimator.test.ts test/chat-completions.test.ts test/responses.test.ts test/messages.test.ts test/model-runtime.test.ts`

Expected: 全部 PASS；请求 body 的字段和 estimator 的输入字段由同一 serializer 产生，测试不能依赖真实网络。

```bash
git add packages/nexum-integrations/src/model-adapters/context-token-estimator.ts packages/nexum-integrations/src/chat-completions.ts packages/nexum-integrations/src/model-adapters/responses.ts packages/nexum-integrations/src/messages.ts packages/nexum-integrations/src/model-runtime.ts packages/nexum-integrations/test/context-token-estimator.test.ts packages/nexum-integrations/test/chat-completions.test.ts packages/nexum-integrations/test/responses.test.ts packages/nexum-integrations/test/messages.test.ts
git commit -m "feat(integrations): 增加协议级上下文 token 估算"
```

### Task 4: 增加本地 provider/model tokenizer 扩展点和上下文预算

**Files:**
- Modify: `packages/nexum-core/src/model.ts`
- Modify: `packages/nexum-core/src/context-tokens.ts`
- Modify: `packages/nexum-core/src/model-protocol.ts`
- Create: `packages/nexum-integrations/src/model-adapters/token-counter.ts`
- Modify: `packages/nexum-integrations/src/model-runtime.ts`
- Test: `packages/nexum-core/test/model-protocol.test.ts`
- Test: `packages/nexum-integrations/test/context-token-estimator.test.ts`

- [ ] **Step 1: 写 provider tokenizer 选择测试。**

注册一个只支持指定 `providerID`/`modelID` 的本地 exact counter，断言匹配时 `source: "provider"`、`confidence: "exact"`；不匹配时必须回退 protocol estimator，并保留 `confidence: "conservative"`，禁止伪造 exact。测试同时断言 estimator 执行期间没有发起任何网络请求。

- [ ] **Step 2: 定义 provider counter capability。**

新增 `NexumContextTokenCounter`：接收协议 serializer 的规范输入和 model snapshot，返回 `inputTokens`；registry 只按显式 provider/model 能力匹配。Core 不依赖 tokenizer 包；Integration 只能接入随应用安装的本地 tokenizer、词表或离线规则，不得通过 HTTP 计数接口补齐能力。

同时将 `contextWindow`、`maxOutputTokens` 作为预算元数据传入 estimate result。输出预留只参与“距离窗口上限”的策略判断，不从 `inputTokens` 中扣除。

- [ ] **Step 3: 实现“精确优先、协议其次、启发式兜底”。**

固定选择顺序：本地 provider exact counter → protocol serializer estimator → Core heuristic fallback。每一级都输出真实 source/confidence；本地 counter 异常不能使发送前的压缩判断失效，应记录 fallback reason 并继续使用下一级。整个选择链必须是同步本地计算，禁止把 Provider 的 `count_tokens`、`countTokens` 或其他 HTTP 预检接口加入链路。

- [ ] **Step 4: 运行 Core 和 Integration 测试。**

Run: `cd packages/nexum-core && bun test test/model-protocol.test.ts test/context-token-standard.test.ts`

Run: `cd packages/nexum-integrations && bun test test/context-token-estimator.test.ts test/model-runtime.test.ts`

Expected: exact、protocol、heuristic 三条路径均 PASS，且不发生真实网络调用；测试中用网络请求计数断言 estimator 维持零网络调用。

### Task 5: 完成使用量校准和可观测事件，不把内部文本泄露到遥测

**Files:**
- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-core/src/model.ts`
- Modify: `packages/nexum-protocol/src/index.ts` only if public event data changes
- Modify: related protocol/core tests

- [ ] **Step 1: 写校准测试。**

让 fake ModelPort 在 `completed` chunk 返回 `usage.promptTokens = 420`，发送前 estimator 返回 400；断言 `run.usage` 同时保留 provider prompt usage 和最后一次 `contextTokens`，并记录无敏感正文的估算来源/误差字段。

- [ ] **Step 2: 实现校准字段。**

只记录数值和 source/confidence，例如 `estimatedContextTokens`、`providerPromptTokens`、`estimationDelta`、`tokenSource`；不记录 message 内容、tool 参数、附件 base64 或完整 schema。`context.compaction.started` 的 `estimatedTokens` 使用触发压缩前同一份本地 estimate，避免 UI 和 run usage 显示两个数字。

- [ ] **Step 3: 判断是否需要公共 Protocol 变更。**

第一版优先保持公共 HTTP API 不变，只在内部 event data 保留兼容字段。如果确实要让客户端展示 breakdown/source，修改 `packages/nexum-protocol/src/index.ts` 后必须从 `packages/client` 执行：

```bash
cd packages/client
bun run generate
bun test
```

禁止手动编辑生成的 client 文件；如果不公开这些字段，则不修改 Protocol/Server HttpApi，也不生成 client。

- [ ] **Step 4: 运行协议测试。**

Run: `cd packages/nexum-protocol && bun test`

Expected: 现有事件 union 和 schema 测试 PASS；若新增公共字段，生成 client 的类型和调用测试同步 PASS。

### Task 6: 移除重复估算、补齐回归测试和 UI 反馈契约

**Files:**
- Modify: `packages/nexum-application/src/index.ts`
- Modify: `packages/nexum-test/src/dev.ts`
- Modify: `packages/nexum-core/test/context-compaction.test.ts`
- Modify: `packages/nexum-core/test/coding-loop.test.ts`
- Modify: `packages/nexum-test/test/compaction-config.test.ts`
- Inspect/modify only if needed: `packages/nexum-chat-surface` existing thinking/compaction status mapping tests

- [ ] **Step 1: 删除应用层重复字符估算。**

移除 `estimateContextTokensByChars` 的压缩用途和 demo 专属 `estimateCompactionTokens`。应用层只把 ModelPort capability 传给 Core；没有 capability 时由 Core fallback 统一处理。保留一次性兼容迁移时的 telemetry adapter，但不能再参与压缩 admission。

- [ ] **Step 2: 补齐标准字段覆盖回归。**

用真实 Core `ModelPrompt` fixtures 覆盖：中文/英文、长 reasoning、tool call JSON、tool result、工具 schema、图片附件、产品 context、压缩后 summary、2999/3000/3001 边界和显式关闭。每个 fixture 断言 `breakdown`，避免以后只改总数而漏掉字段。

- [ ] **Step 3: 验证现有思考动画复用。**

不新建动画组件、不复制 CSS。复用现有 `Agent 正在回复` / `思考中` 状态映射；在 `context.compaction.started` 到 completed/failed 期间只切换现有状态文案为 `压缩中`，压缩结束恢复 `思考中` 或模型回复状态。添加事件驱动测试，保证开始压缩后不会出现空白 composer/空白消息区。

- [ ] **Step 4: 运行全部受影响包测试。**

Run: `cd packages/nexum-core && bun test`

Run: `cd packages/nexum-integrations && bun test`

Run: `cd packages/nexum-application && bun test`

Run: `cd packages/nexum-test && bun test test/compaction-config.test.ts`

Expected: Core、Integration、Application 全部 PASS；演示配置测试 PASS；任何全量发布/环境依赖失败都单独记录，不修改无关模块。

### Task 7: 端到端验证、检查和交付

**Files:**
- Inspect: `packages/nexum-test/src/dev.ts`
- Inspect: `packages/nexum-chat-surface`
- Inspect: `packages/nexum-protocol/src/index.ts`
- Modify: only test/documentation files required by failed checks

- [ ] **Step 1: 启动 live demo 并验证真实流程。**

从开发 worktree 运行：

```bash
bun run dev:live
```

使用旧 Session 和新 Session 各发送一条消息，确认：输入后立即出现现有思考状态；估算达到 3000 时先出现现有“压缩中”状态；压缩完成后继续模型调用；未达到阈值时不发生压缩；失败时 UI 显示现有失败状态且可以继续运行。记录浏览器 Network 中模型请求前是否发布了 `context.compaction.started`，不要只以最终回复时间判断。

- [ ] **Step 2: 运行受影响包的 typecheck。**

```bash
cd packages/nexum-core && bun typecheck
cd ../nexum-integrations && bun typecheck
cd ../nexum-application && bun typecheck
cd ../nexum-test && bun typecheck
```

Expected: 各包 typecheck PASS；不得直接运行 `tsc`。

- [ ] **Step 3: 运行根目录 canonical check。**

```bash
cd /Users/lvdaxianer/workspace/my/project/nexum-ai
bun run check
```

Expected: lint/typecheck 通过。若仍出现已知的 `packages/nexum-server/test/skill-api.test.ts` 找不到 `@nexum/integrations` 声明问题，记录为既有基线问题，不把它伪装成 token 标准变更造成的问题。

- [ ] **Step 4: 做计划实现后的质量审计。**

运行：

```bash
rg -n "estimateCompactionTokens|estimateContextTokensByChars|ContextCompactionPort" packages
git diff --check
git status --short
```

Expected：demo 和 application 不再保留第二套压缩估算；所有 `ContextCompactionPort` double 只实现 `compact`；工作区中用户已有的 `.gitignore` 修改和 `PROMO.md` 未跟踪文件保持原样。

- [ ] **Step 5: 按项目约定提交并记录已知限制。**

建议提交顺序：

```bash
git commit -m "feat(core): 定义上下文 token 标准"
git commit -m "fix(core): 按完整模型上下文触发压缩"
git commit -m "feat(integrations): 增加协议级上下文 token 估算"
git commit -m "test(core): 验证上下文压缩边界"
```

交付说明必须明确：第一版的 `protocol` source 是协议感知的本地保守估算，不等于 Provider exact tokenizer；后续接入 tokenizer 只能增加本地 provider counter，不改变 Core 的压缩协议和事件语义，也不能增加远程 token 计数请求。

## 验收标准

- `ContextCompactionPort` 不再承担 token 估算；Core 有唯一的 token 标准和 heuristic fallback。
- Chat Completions、Responses、Messages 的 estimator 复用真实 serializer，三者可以有不同 token 数，但不能漏算 reasoning、tool call、tool result、tool schema、附件或协议开销。
- 默认阈值 3000 表示完整模型输入 token 估算，达到阈值就主动压缩；默认启用，显式关闭仍可用。
- 压缩触发事件包含 `estimatedTokens`、source、confidence 和安全的 breakdown；不含正文、工具参数、base64 或完整 schema。
- provider `promptTokens` 与发送前本地估算可校准，但 provider 响应不参与发送前 admission，且发送前绝不调用远程 token 计数接口，避免再次出现发送后等待 50 秒才发现需要压缩。
- 思考/压缩 UI 复用现有动画和状态组件，不引入第二套动画；压缩期间不出现空白状态。
- 任何公共 Protocol/Server `HttpApi` 变更都经过 `packages/client` 的 `bun run generate`，没有直接编辑 generated client。
