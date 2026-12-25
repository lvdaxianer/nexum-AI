# T3 附件边界与上传兼容性审计

## 结果

通过。附件边界、上传 Header 兼容性和 UI 摘要文案已按设计完成，可以进入 CSV 数据源任务。

## 证据

- RED：新增的 100 MiB、批次、中文文件名和 UI 文案测试在实现前失败。
- ChatSurface 聚焦测试：`bun test test/attachment-context.test.ts --test-name-pattern 'accepts arbitrary|validates attachment batch|routes oversized table|keeps pixel'`，7 个测试通过。
- ChatSurface 文件输入测试：`bun test test/chat-file-context.test.ts`，6 个测试通过。
- Server：`bun test test/attachment-resource.test.ts test/attachment-resource-api.test.ts`，8 个测试通过。
- Surface Adapter：`bun test test/default-adapter.test.ts`，10 个测试通过，包含中文文件名 ASCII-safe Header 场景。
- 类型检查：Server 与 Surface Adapter `bun run typecheck` 通过；ChatSurface 仅因既有缺失依赖 `@mdgate/doc` 失败。
- 静态检查：`bun run lint` 与 `git diff --check` 通过。

## 边界审查

- 资源单文件默认限制为 100 MiB；ChatSurface 批次限制为 10 个、总量 256 MiB；图片仍保持 20 MiB 内联限制。
- 资源引用和内联附件在 Server Prompt admission 处合并校验数量与总字节，避免只在 UI 侧校验。
- CSV、文档和压缩包超过内联阈值时仍走资源上传，不转换为完整 Base64 Prompt。
- 非 ASCII 文件名只以 UTF-8 字节十六进制写入幂等 Header，ASCII 文件名保持既有稳定值；请求体仍保留原始显示文件名。
- 三种界面语言的附件摘要均使用批次 `limit` 插值，不再把图片 20 MB 当作总量上限。
- 未修改用户工作区、附件资源根目录语义或既有分块大小。

## 已知基线问题

- ChatSurface 全量附件测试中 DOCX fixture 在当前 worktree 缺失，DOC 解析依赖 `@mdgate/doc` 未安装；这些失败与本任务改动无关，相关聚焦测试和 Adapter/Server 测试均通过。

## 结论

T3 per-task audit 通过；任务清单已标记 3.1 至 3.4 完成。
