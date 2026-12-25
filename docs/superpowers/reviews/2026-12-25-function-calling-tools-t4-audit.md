# T4 CSV 数据源审计

## 结果

通过。CSV 已具备按需、流式、有界和 Session 隔离的结构化读取能力，可以进入预制 Tool Group 任务。

## 证据

- RED：`csv-data-source.test.ts` 在数据源模块不存在时失败，随后以实际附件 Store 驱动实现。
- CSV 聚焦测试：`bun test test/csv-data-source.test.ts`，5 个测试通过。
- Server 资源与 CSV 回归：`bun test test/csv-data-source.test.ts test/attachment-resource.test.ts`，10 个测试通过。
- Server 全量回归：`bun test`，183 个测试、917 个断言全部通过。
- Server 类型检查：`bun run typecheck` 通过。
- 根 lint：`bun run lint` 通过；`git diff --check` 通过。
- 根 `bun run check` 在已有 ChatSurface `@mdgate/doc` 缺失依赖处失败，Server/Protocol/Surface Adapter 等受影响包没有错误；该基线问题不属于 T4。

## 边界审查

- `csv-stream.ts` 只从 `CsvByteSource.read(offset, length)` 读取有限 chunk，支持 UTF-8、CRLF、引号逗号、引号换行和转义引号，不调用全文件 `readFile`。
- `csv-data-source.ts` 提供 inspect/sample/query/aggregate，所有操作带 `sessionID` 与 `attachmentID`，结果只含源引用、列、行和聚合值，不含服务器绝对路径。
- 查询使用结构化列、过滤器、投影、limit、maxBytes 和 HMAC cursor；cursor 绑定 Session、附件和查询摘要，篡改或跨资源使用会失败。
- 聚合支持 COUNT/SUM/AVG/MIN/MAX，限制分组数、结果字节和执行时间；取消和超时返回稳定错误。
- Attachment Resource Store 新增受控 chunk reader，并用流式哈希完成上传校验；CSV ready 阶段只建立有限样本索引和摘要，完整 CSV 保留在资源工作区按需读取。
- 100 MiB 默认资源限制仍由 Store 在创建阶段执行。

## 结论

T4 per-task audit 通过；任务清单已标记 4.1 至 4.4 完成。
