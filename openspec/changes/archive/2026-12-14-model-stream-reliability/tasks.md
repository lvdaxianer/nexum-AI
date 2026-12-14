# Tasks

## 1. 模型流生命周期修复

- [ x] 1.1 先以真实 `ReadableStream` fixture 为 Chat Completions 与 Responses 增加 RED 测试，覆盖增量顺序、协议终止、有效 payload 后干净 EOF、空流失败、AbortSignal 取消时 reader cleanup，以及只产生一次 `completed`；验证命令：`bun test test/model-adapters-stream.test.ts`（在 `packages/nexum-integrations` 目录执行）。
- [ x] 1.2 实现两个适配器的 EOF 归一化、AbortSignal-aware reader cleanup 与唯一终止出口，保持协议中立的增量 chunk 和错误分类；验证命令：`bun test test/model-adapters-stream.test.ts`。
- [ x] 1.3 增加 Core 模型等待/取消回归测试，并让默认开发运行时传入有限 `modelTimeoutMs`；验证取消、超时后 Session 与 execution 均为终态，命令：`bun test test/run-lifecycle.test.ts test/cancellation.test.ts`（在 `packages/nexum-core` 目录执行）及对应 `packages/nexum-test` 定向测试。
- [ x] 1.4 完成文档、规格和实现自审，运行受影响包 `bun typecheck`、根目录 `bun run check`，并记录流式增量、取消、EOF 和超时验证证据；受影响包检查通过，根检查仅被 `@nexum/test` 既有依赖缺失/深度类型与 Node 堆内存限制阻断。

## Workflow follow-up

- 通过代码审查、项目可靠性与前端交互检查后提交原子 commit。
- 将 task branch 合并回 `develop`，验证合并结果后归档 OpenSpec change。
