# T5 Function Calling 工具包审计

## 结果

通过。独立 `nexum-function-calling` 包已经提供协议化 Registry、抽象 capability ports，以及附件、CSV、JSON、文档四个预制只读 Tool Group。Application 只通过显式 Session 注册桥接它们，导入或安装工具包不会改变默认目录。

## 证据

- Function Calling 包测试：`bun test`，11 个测试、27 个断言通过。
- Function Calling 包类型检查：`bun run typecheck` 通过。
- Application 桥接测试：`bun test test/function-calling-runtime.test.ts`，2 个测试通过。
- Application 类型检查：`bun run typecheck` 通过。
- Application 全量测试：225 个测试通过，1 个既有 `LocalForkAdapter` 事件序列测试因额外 `subagent.review.ready` 事件失败；该失败与本任务无关，新增桥接测试通过。
- 根 lint：`bun run lint` 通过。
- `git diff --check` 通过。
- `bun run build:packages` 成功生成 `function-calling` 以及 registry、ports、attachment、csv、json、document 的 JavaScript 入口；全量声明阶段在既有 ChatSurface `@mdgate/doc` 缺失依赖处停止。

## 边界审查

- `packages/nexum-function-calling/package.json` 只有 `@nexum/protocol` runtime dependency；没有 Agent Loop、Application、Server、UI、文件系统、数据库、HTTP 客户端或模型 SDK 依赖。
- Registry 默认 definitions 为空，只允许显式 `registerTool` / `registerGroup`；重复 Tool/Group ID、Group safety 降级和缺失 capability 均在边界返回稳定错误。
- Application 的 `registerTool(sessionID, ...)` 与 `registerToolGroup(sessionID, ...)` 只写入目标 Session 的 Registry。未注册时目录保持原样，Session B 不会看到 Session A 的 Tool。
- `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly` 均声明 `readonly`、`builtin` 来源和边界 Schema；执行通过抽象 Port，不依赖具体存储实现。
- CSV Tool 只接受 columns、filters、limit、cursor、measures 等结构化输入；运行时会拒绝未知 `sql` 字段，并为成功结果返回 attachment citation。
- 所有 read/sample/query/read-document 入口都带默认和最大字节/行数边界；未配置 Port 返回 `tool_configuration`，而不是静默执行。

## 结论

任务 2.1–2.3 与 5.1–5.3 完成；T5 变更可以提交并合并到 `develop`。根检查剩余的 ChatSurface `@mdgate/doc` 问题沿用 T2–T4 已记录的基线，不扩大本任务范围。
