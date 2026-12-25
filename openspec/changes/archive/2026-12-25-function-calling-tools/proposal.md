# Proposal

## Why

Nexum 已经具备附件资源上传、关键词检索和有界读取能力，但 Agent 仍缺少面向 CSV 数据集的结构化查询能力，且预制 Tool 与 Agent Runtime 的边界还不够清晰。现在需要把 Tool 定义、Tool Group、调用结果和抽象数据源统一成协议化能力，并通过宿主显式注入，支持 100 MiB 附件和可复用的 CSV 分析工具。

## What Changes

- 新增协议化 Function Calling 契约，定义 Tool、Tool Group、Invocation、Result、Error、Schema 和来源引用。
- 新增内部 `packages/nexum-function-calling` 模块，提供预制 Tool Group、抽象 Executor 和显式 Registry。
- 通过公共 `nexum-ai/function-calling/...` subpath 导出内置 Tool 模块；打包默认包含所有模块，但 Runtime 默认不向 Agent 注入任何 Tool。
- 支持单个 Tool 或整个 Tool Group 手动注入，并拒绝重名、未注册和跨 Session 的 Tool 调用。
- 提供 `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`workspace.readonly` 和 `git.readonly` 等只读 Group；写入、Shell、浏览器写操作和编排能力保持显式授权。
- 新增 CSV 结构化能力：Schema、抽样、按列查询、结构化过滤、游标分页和统计聚合；CSV 查询只返回有界结果，不把完整文件放入模型上下文。
- 将附件单文件上限调整为 100 MiB，单次最多 10 个文件、总量最多 256 MiB，并保留 Session 附件隔离、分块上传、校验和及断点续传。
- 将 CSV 大文件处理改为流式或有界扫描，避免一次性读取整个文件；查询必须支持超时、取消和结果边界。
- 修复包含非 ASCII 文件名的附件幂等上传请求，并修正 ChatSurface 中过期的 `20 MB` 附件总量文案。
- 更新协议、模块、发布 subpath、CSV 工具和多语言 README 文档及验证脚本。

## Capabilities

### New Capabilities

- `function-calling-tools`: 定义协议化 Tool、Tool Group、显式注册、调用结果和预制只读工具模块。
- `csv-dataset-query`: 为 Session 附件提供有界的 CSV Schema、抽样、查询、分页和聚合能力。

### Modified Capabilities

- `attachment-context`: 将附件批次限制调整为最多 10 个、总量 256 MiB，并将资源单文件限制调整为 100 MiB。
- `attachment-resource`: 将默认资源上限调整为 100 MiB，并支持 CSV 资源的流式或有界解析与结构化查询边界。
- `session-tool-runtime`: 允许协议化预制 Tool 以显式单 Tool 或 Tool Group 方式注册和注入，同时保持 Session 隔离、Catalog 过滤和统一 Function Calling shape。
- `package-publishing`: 为 Function Calling 模块增加 `nexum-ai/function-calling/...` 公共 subpath，并保持单一公共包和编译产物边界。

## Impact

- Affected packages: `nexum-protocol`, `nexum-function-calling`（新包）、`nexum-core`, `nexum-application`, `nexum-server`, `nexum-client`, `nexum-chat-surface` and release verification.
- Runtime dependencies remain directed through Protocol/Core/Application boundaries; the Function Calling package consumes abstract ports and does not depend on a concrete Agent loop, UI, HTTP transport, filesystem adapter or model SDK.
- Existing generic attachment search/read behavior remains compatible; new CSV tools are opt-in and do not appear in the default Agent catalog.
- The public package build must include the new module and declarations under stable subpaths without publishing `@nexum/*` workspace packages.
