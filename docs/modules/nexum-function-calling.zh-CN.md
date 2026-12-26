# `nexum-ai/function-calling`

[English](nexum-function-calling.md) · 简体中文 · [繁體中文](nexum-function-calling.zh-TW.md) · [Español](nexum-function-calling.es.md) · [日本語](nexum-function-calling.ja-JP.md) · [한국어](nexum-function-calling.ko-KR.md) · [Português (Brasil)](nexum-function-calling.pt-BR.md)

安装方式：`npm install nexum-ai`。`@nexum/function-calling` 是仓库内部 workspace 包名，不是单独发布的公共 npm 包。

## 职责与边界

提供协议可序列化的 Tool 定义、显式 Registry、抽象 capability Port 和预制 Tool Group。运行时依赖只有 `@nexum/core` 和 `@nexum/protocol`；实现只调用抽象 Port，不直接依赖具体文件系统、数据库、HTTP 客户端或模型 SDK。导入任何 subpath 或构造 Resolver 实例都不会自动修改 Runtime 或 Session 的工具目录。

不再发布 Git、Web 和旧 Workspace Group/subpath（不影响独立的 `nexum-ai/web` Runtime）。

## 公共 subpath 清单

- `nexum-ai/function-calling`
- `nexum-ai/function-calling/registry`
- `nexum-ai/function-calling/ports`
- `nexum-ai/function-calling/resolver`
- `nexum-ai/function-calling/attachment`
- `nexum-ai/function-calling/csv`
- `nexum-ai/function-calling/json`
- `nexum-ai/function-calling/document`
- `nexum-ai/function-calling/spreadsheet`
- `nexum-ai/function-calling/filesystem`
- `nexum-ai/function-calling/browser`
- `nexum-ai/function-calling/shell`
- `nexum-ai/function-calling/orchestration`

## 预制 Group 与基础文件工具

预制 Group ID 包括 `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`spreadsheet.readonly`、`filesystem`（只读 `filesystem_read`、`filesystem_list`、`filesystem_search`）、`browser.readonly`、`shell` 和 `orchestration`。

Application Runtime 另行默认注册工作区工具 `read`、`write`、`delete`、`list`、`search`（限定在 Session 工作区内，受 Host Port 与 Permission Policy 约束；`edit` 仅为兼容执行别名，不在默认模型目录中）。

## 使用 Tool Resolver Chain 按需加载工具

`attachment`、`csv`、`json`、`document`、`spreadsheet` 子路径导出的 Resolver Factory 返回 `NexumToolResolver`：

- **显式注册**：传给 `NexumRuntimeOptions.toolResolvers`，或调用 `runtime.registerToolResolver(...)`。
- **每次模型请求前按 Session 隔离解析**：上下文包含 Session ID 和附件元数据（带点号的 `extension` 如 `.csv`、`mime`、`sizeBytes`、`status`、标量 `metadata`；`permissions`/`parser` 在宿主传入 `toolContext` 时提供）。预制 Factory 只匹配 `status === "ready"` 的附件。
- **只暴露可执行绑定**：每个 contribution 同时绑定定义与执行器。预制 Factory 在未配置 `dataSource` 时不返回任何工具；Core 会剔除非法 binding 并在 `resolution.failures` 报告 `invalid_contribution`。`nexum-ai` 未内置 `SpreadsheetDataSourcePort` 实现，spreadsheet 工具必须由宿主提供实现了 `inspect` 和 `sample` 的数据源。
- **自定义 Resolver**：使用 `nexum-ai/core`（或 `nexum-ai/core/tools`）的 `createNexumToolResolverChain` 等抽象，或 `nexum-ai/function-calling/resolver` 的 `createNexumFunctionCallingToolResolver`。

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"
import { createNexumToolResolverChain } from "nexum-ai/core/tools"
import type { CsvDataSourcePort, DocumentDataSourcePort, SpreadsheetDataSourcePort } from "nexum-ai/function-calling/ports"

declare const csvPort: CsvDataSourcePort
declare const docPort: DocumentDataSourcePort
declare const sheetPort: SpreadsheetDataSourcePort

const resolvers = [
  createCsvToolResolver({ dataSource: csvPort }),
  createPdfToolResolver({ dataSource: docPort }),
  createSpreadsheetToolResolver({ dataSource: sheetPort }),
]
const chain = createNexumToolResolverChain(resolvers)
// On an Application Runtime: pass `toolResolvers: resolvers` to options,
// or call `runtime.registerToolResolver(resolvers[0])`.
```


## 组合、可见性过滤与同名优先级

- Session 级 Group 预注册用 `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)`；`setToolGroupVisibilityResolver(...)` 只过滤预注册的 Function Calling Group，不过滤 Resolver Chain 产出的工具。
- Skill Session Tool 优先于宿主全局工具；宿主全局内置工具（如内置 `attachment_search`、`attachment_read`）优先于同名 Function Calling Group 或 Resolver 工具，参数 schema 不会随附件状态改变。

## 验证（仓库内开发）

`bun test --cwd packages/nexum-function-calling` 和 `bun run --cwd packages/nexum-function-calling typecheck`。
完整说明见[包 README](../../packages/nexum-function-calling/README.zh-CN.md)。
