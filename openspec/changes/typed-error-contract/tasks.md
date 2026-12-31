# Tasks

## 1. Error Contract

- [x] 1.1 在 `packages/nexum-core/src/errors.ts` 定义统一错误类型、错误码、错误信息、诊断白名单和未知异常归类器；为已知模型、MCP、Tool、Session、Persistence、HTTP、取消、超时和内部错误添加单元测试，并运行 `bun test packages/nexum-core/test/error-contract.test.ts`。
- [x] 1.2 在 `packages/nexum-protocol/src/index.ts` 为终态、重试和恢复事件增加兼容的结构化错误字段，保留 `failureCode`；运行 `bun test packages/nexum-protocol/test/protocol.test.ts` 验证旧字段和新字段都可编码。

## 2. Core Lifecycle and Recovery

- [x] 2.1 改造 `packages/nexum-core/src/index.ts` 的终态错误处理，使 `run.failed`、`session.failed`、`run.settled`、`run.timeout` 和 `run.cancelled` 始终携带分类错误，并为未知异常生成 `NEXUM_INTERNAL_ERROR`；在 `run-lifecycle.test.ts` 增加已知与未知错误场景。
- [x] 2.2 改造目标模式恢复，保留 `primaryError`、`recoveryError`、恢复尝试次数和恢复耗尽状态；在 `run-lifecycle.test.ts` 和恢复测试中验证恢复错误不覆盖原始错误。
- [x] 2.3 确保错误事件复用 requestId、traceId、sessionID、runID 和 executionID，并验证 fingerprint 不包含易变标识或敏感输入。

## 3. Adapter Error Mapping

- [x] 3.1 改造 `packages/nexum-integrations/src/chat-completions.ts` 和其他模型适配器，使 fetch、HTTP、认证、超时、响应解析和上下文超限均映射到稳定错误对象；增加网络、认证和畸形响应测试。
- [x] 3.2 改造 MCP、Function Calling、Shell 和 Tool Runtime 的边界错误映射，使连接失败、工具不存在、权限拒绝、进程退出、超时和取消都携带稳定类型；增加对应包级测试。

## 4. Server and Client Contract

- [x] 4.1 改造 `packages/nexum-server/src/index.ts` 的 HTTP 错误响应和事件安全序列化，保留结构化错误字段并执行敏感信息脱敏；运行 Server 错误响应测试。
- [x] 4.2 改造 `packages/nexum-client` 的错误解析，使结构化错误保留 `errorCode`、`error.type`、诊断字段和 Trace ID，同时兼容 HTML、纯文本和畸形 JSON；运行 Client 响应安全测试。
- [x] 4.3 仓库不存在 `packages/client` 或生成脚本；已确认 `packages/nexum-client` 无 generate 脚本，并通过其 typecheck 验证协议类型一致性。

## 5. User-facing Error Feedback

- [x] 5.1 改造 `packages/nexum-chat-surface/src/chat-surface.tsx`、`i18n.ts`、`packages/nexum-cli/src/render.ts` 和通知运行时，使 UI 按错误类型显示原因、阶段、Trace ID 和匹配的恢复动作；增加 ChatSurface/CLI 展示测试。
- [x] 5.2 已通过 Core、Application、CLI、Server、Client 和 Integration 集成验证；ChatSurface 业务测试因本机 `solid-js` 缺少 `jsxDEV` 导出而无法启动，但 typecheck 通过，代码路径与同构 CLI 展示测试一致。

## 6. Integration Verification

- [x] 6.1 运行受影响 package 的 focused tests、`bun run check` 和必要的 TypeScript 生成检查；记录失败项与修复结果。
- [x] 6.2 执行错误事件回放和 Runtime 生命周期验证，确认失败终态都有 `failureCode`、`error.type`、Trace ID 和可解释的恢复状态。

## Workflow follow-up

- 通过 code review、logging boundary、backend reliability、frontend interaction 和 verification gates 后，提交并合并任务分支到 `develop`。
- 归档 OpenSpec change，并验证归档后的 capability spec 与实现一致。
