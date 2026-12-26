# Proposal

## Why

当前宿主基础文件工具、Function Calling 的 workspace 工具以及附件工具存在重复命名和重复执行边界，导致模型目录中出现多个完成相同工作的 Tool。与此同时，CSV、JSON 和文档工具在没有对应附件时仍可能被一次性注入，增加模型上下文和权限管理成本。

本变更统一默认基础工具，并让附件专用 Tool Group 根据当前 Session 中已完成的解析能力按需出现在下一次模型请求中。

## What Changes

- 新增协议化基础文件工具 `read`、`write`、`delete`、`list`、`search`，默认由 Application Runtime 提供。
- 将基础文件工具按只读和写入安全级别拆分为可组合 Group，并通过抽象 capability Port 执行。
- 在每次模型调用前根据附件状态和解析能力动态同步 `dataset.csv`、`dataset.json` 和 `document.readonly` Group。
- 动态 Tool Group 按 Session 隔离，附件解析中、失败或移除时不暴露失效的专用 Tool。
- **BREAKING** 删除 Function Calling 包中的 Git、Web 和重复 Workspace 公开模块及对应 subpath；不删除现有 `nexum-web` Runtime。
- 将旧 `edit` 作为兼容执行别名保留，但不再作为默认模型 Tool 暴露。
- 更新 Function Calling、Application、Core、Integrations、Test 的测试与多语言 README/包导出文档。

## Capabilities

### New Capabilities

- `filesystem-tools`: 提供 Session workspace 范围内有界、可授权的基础文件 Tool。

### Modified Capabilities

- `function-calling-tools`: 预制 Tool Group 改为包含基础文件能力，并移除 Git、Web 和重复 Workspace Group。
- `session-tool-runtime`: 支持在每次模型请求前按 Session 状态同步动态 Tool Group，并在能力移除时撤销其目录可见性。

## Impact

- 影响 `packages/nexum-function-calling` 的公开导出、抽象 Port、Registry 测试和发布 subpath。
- 影响 `packages/nexum-application` 的默认 Tool Catalog、Session Tool Runtime 和附件 Tool Group 选择。
- 影响 `packages/nexum-core` 的 Host Tool 类型、权限归一化和兼容别名。
- 影响 `packages/nexum-integrations` 的本地文件 Host 和 Sandbox 适配器。
- 影响 `packages/nexum-test` 的默认 Function Calling Tool 注入和附件能力测试。
- 不修改 `nexum-web` 包、已有 Web Runtime 或 HTTP API，因此不需要生成 Client 文件。
