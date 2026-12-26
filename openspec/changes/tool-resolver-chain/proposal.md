# Proposal

## Why

当前附件工具主要通过 Session 级可见性逻辑拼接，CSV、PDF、XLSX 等能力容易与 Agent、附件格式判断和具体应用绑定，导致工具定义已经显示但执行实现没有稳定绑定。Runtime 需要一个由 Core 统一调度、由应用自行决定匹配条件的通用 Resolver Chain。

## What Changes

- 在 Core 增加通用的 Tool Resolver、Resolve Context、Tool Contribution 和 Resolver Chain 抽象。
- 在每次模型请求前，按 Session 执行已注册的 Resolver，动态生成隔离的 Tool Catalog。
- Resolver 只接收规范化的附件后缀、MIME、大小、状态、解析能力、权限和能力元信息，由实现方自行判断是否返回工具。
- 将 Tool Definition 与 Executor 绑定为同一个 Contribution，避免模型看到工具但执行时找不到实现。
- 在 Function Calling 包中提供 CSV、PDF/Document、XLSX/Spreadsheet 的 Resolver Factory，并通过 subpath 导出。
- 保证导入 Function Calling subpath 或创建 Resolver 不会自动修改任何 Runtime 或 Session 的工具目录。
- 保留基础工具的默认注入策略，附件类工具只有在 Resolver 返回后才进入当前 Session 的模型目录。

## Capabilities

### New Capabilities

- `tool-resolver-chain`: 提供按 Session、按请求执行的可组合 Tool Resolver 链，以及由 Resolver 动态贡献模型工具的标准行为。

### Modified Capabilities

- 无

## Impact

- 影响 `nexum-core` 的 Tool Catalog 和 Session 请求前解析流程。
- 影响 `nexum-function-calling` 的工具工厂、CSV/Document/Spreadsheet subpath 导出。
- 影响 `nexum-application` 的 Runtime 初始化和 Session Tool Runtime 组装方式。
- 不新增 HTTP 路由，不要求 Client 依赖 Core 或 Function Calling。
