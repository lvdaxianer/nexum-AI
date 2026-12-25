# T2 协议契约审计

## 结果

通过。协议 DTO、解析器和构造器满足本任务边界，可以进入解耦工具包任务。

## 证据

- RED：新增 `function-calling.test.ts` 在导出不存在时失败，证明测试先于实现。
- GREEN：`bun test test/function-calling.test.ts` 通过，4 个测试、9 个断言全部成功。
- 回归：`packages/nexum-protocol` 的 `bun test` 通过，45 个测试全部成功。
- 类型：`packages/nexum-protocol` 的 `bun run typecheck` 通过。
- 规格：`bunx openspec validate function-calling-tools --strict` 通过。
- 差异：`git diff --check` 通过。
- 全仓 `bun run check` 在既有 `@nexum/chat-surface` 的 `@mdgate/doc` 缺失依赖处失败；协议包相关 lint/typecheck 没有失败，未在本任务中扩大范围处理该基线问题。

## 边界审查

- Function Calling 契约只包含字符串、数字、布尔值、数组和对象等 JSON 数据；没有函数、请求对象、文件句柄、数据库连接、Agent 或 UI 引用。
- `parseNexumToolDefinition` 拒绝空 Tool ID、非法安全等级、非法来源和不可序列化 Schema。
- `parseNexumToolGroup` 拒绝空工具组和跨 Group 工具，保留声明的安全等级与 capability 信息。
- 失败结果只暴露稳定错误码、调用方安全消息和可选重试标志，不携带堆栈或实现对象。
- 本任务未修改 HTTP API、Server、Client 生成代码或默认 Tool Catalog。

## 结论

T2 per-task audit 通过；任务清单已标记 1.1 和 1.2 完成。
