# Task 1 Audit — 适配器参数与多语言文档同步

## Result

通过。文档内容与当前适配器实现、模型容量 preset 和协议请求参数一致，未扩大到运行时行为变更。

## Evidence

- RED：七种模型适配器文档先因缺少 `contextWindow`、`maxOutputTokens`、`maxTokens` 和 `max_tokens` 检查失败。
- GREEN：七种适配器详细文档均包含四个参数，并逐一匹配实现导出的 50 个 preset 容量值。
- README：七个根 README 和七个 `packages/nexum-integrations` README 的参数入口、字段说明和语言链接检查通过。
- Docs：`bun run verify:docs` 通过（16 个模块）；`git diff --check` 通过。
- OpenSpec：`openspec validate adapter-docs-alignment --strict` 通过；变更声明为 docs-only 并跳过 spec delta。
- Lint：`bun run lint` 通过。
- Full check：`bun run check` 的 lint 与 15 个 package typecheck 通过；`@nexum/test` typecheck 因既有 Node heap OOM 退出（exit 137），与本次 Markdown 变更无关。
- 代码范围：无运行时代码、公共 API、客户端生成文件、依赖或凭据变更。

## Review

- `maxTokens` 明确为 Messages 协议默认 `8,192`，序列化为 `max_tokens`。
- `maxOutputTokens` 明确为模型 preset 的可选、已核实最大输出容量，不与协议请求参数混用。
- `contextWindow`、`maxOutputTokens` 缺失的 preset 保持 `— / —`，没有用猜测值补齐。
- 非中文根 README 的模型适配器链接已改为对应语言文档。
