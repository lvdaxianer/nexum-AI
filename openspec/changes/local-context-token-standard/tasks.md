# Tasks

## 1. Core token 标准与本地 fallback

- [x] 1.1 在 `packages/nexum-core/src/context-tokens.ts` 定义 `NexumContextTokenEstimate`、`NexumContextTokenEstimator`、source/confidence/breakdown 类型，实现同步且零网络的完整 Prompt heuristic；用 `packages/nexum-core/test/context-token-standard.test.ts` 覆盖消息、reasoning、tool call、tool result、tool schema、附件和 base64 不线性计数，并运行 `cd packages/nexum-core && bun test test/context-token-standard.test.ts`。
- [x] 1.2 从 `ContextCompactionPort` 删除 token estimate 职责，为 `ModelPort` 和 `NexumModelProtocol` 增加本地 estimator capability，并运行 `cd packages/nexum-core && bun test test/capability-contract.test.ts test/model-protocol.test.ts` 验证自定义协议仍可注册且缺失 estimator 可回退。

## 2. Core 压缩准入

- [x] 2.1 改造 `compactMessagesIfNeeded`，在解析临时 context 和工具定义后按完整 `ModelPrompt` 估算，3000/2999/显式关闭边界分别发布或不发布压缩事件；运行 `cd packages/nexum-core && bun test test/context-compaction.test.ts test/coding-loop.test.ts`。
- [x] 2.2 让压缩开始事件携带安全的 estimatedTokens、source、confidence 和 breakdown，并确保产品 context 不进入摘要但进入预算；用 Core 事件断言验证不泄露正文、工具参数和 base64，运行同一组 Core 测试。

## 3. 三种协议的本地计数

- [x] 3.1 新增协议无关的本地计数 primitive，复用 Chat Completions、Responses、Messages 的真实 serializer，并为每个协议接入 estimator；运行 `cd packages/nexum-integrations && bun test test/context-token-estimator.test.ts test/chat-completions.test.ts test/responses.test.ts test/messages.test.ts` 验证 reasoning、tool call/result、tool schema、附件和协议开销。
- [x] 3.2 让 configured ModelPort 透传 estimator，且 estimator 使用 Session model snapshot、不调用网络、不切换协议；运行 `cd packages/nexum-integrations && bun test test/model-runtime.test.ts` 并用网络调用计数断言零远程计数请求。

## 4. 官方 Provider 的本地能力绑定

- [x] 4.1 增加本地 `NexumContextTokenCounter` registry，支持 Provider/model 精确本地 tokenizer、协议估算和 Core fallback 的固定优先级；运行 `cd packages/nexum-integrations && bun test test/context-token-estimator.test.ts` 验证 exact/protocol/heuristic 三条路径和 fallback。
- [x] 4.2 为 OpenAI、Anthropic、DeepSeek、Moonshot、Qwen、GLM、MiniMax、Mistral、Gemini 9 个官方 adapter 绑定本地 tokenizer/规则或协议 fallback，更新安全 catalog 能力字段；运行 provider catalog 和 model runtime 测试，确认 9 个 adapter 均可本地估算且无任何 HTTP count 请求。

## 5. 用量校准与应用装配

- [x] 5.1 删除 `packages/nexum-application/src/index.ts` 和 `packages/nexum-test/src/dev.ts` 的重复字符估算，保留 provider usage 作为事后校准；运行 `cd packages/nexum-application && bun test test/runtime.test.ts` 与 `cd packages/nexum-test && bun test test/compaction-config.test.ts`。
- [x] 5.2 为 `run.usage` 和 compaction 事件增加安全数值校准字段，验证不包含消息正文、工具参数、schema 或附件内容；运行 `cd packages/nexum-core && bun test test/run-lifecycle.test.ts test/context-compaction.test.ts`。

## 6. ChatSurface 状态反馈

- [x] 6.1 在现有 thinking/activity 映射中复用动画展示 `压缩中`，处理 started/completed/failed 状态且不新增动画组件、不出现空白；运行现有 ChatSurface 组件测试或 `packages/nexum-test` live UI 验证。
- [x] 6.2 完成旧 Session 与新 Session 的真实界面验证：输入立即出现思考状态，超过 3000 token 估算量后先显示上下文压缩，压缩完成后继续模型调用并回复；仓库未提供 `bun run dev:live` 脚本，因此使用已配置模型的真实本地服务完成等价验证。

## 7. 集成验证与交付

- [x] 7.1 在受影响包目录运行 Core、Integrations、Application、Protocol、Test 全部测试和 `bun typecheck`，确认本地计数路径不引入网络请求；本次未修改公共 HttpApi，因此无需生成 client 文件。
- [x] 7.2 已从仓库根目录运行 `bun run check`、`openspec validate local-context-token-standard --strict`、`git diff --check`，完成计划与实现一致性审计，并确认既有 `.gitignore`、`PROMO.md` 用户改动未被覆盖。

## Workflow follow-up

- 每个任务通过 RED/GREEN、领域 review、per-task audit 后单独提交，并合并回 `develop`。
- 所有任务完成后运行 OpenSpec verify，归档 `local-context-token-standard`，再检查 `develop` 包含全部任务提交。
