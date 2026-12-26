# Nexum Function Calling

[English](README.md) · 简体中文 · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Português (Brasil)](README.pt-BR.md)

Function Calling 通过单一公共包 `nexum-ai` 发布，不单独发布公开的 `@nexum/*` 包。

```bash
npm install nexum-ai
```

从稳定 subpath 导入协议优先的 Registry 或预制 Group：

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## 按附件懒加载工具（Tool Resolver Chain）

Function Calling 提供一组 Resolver Factory，用于按附件元信息按需贡献工具。可以在创建 Runtime 时通过 `NexumRuntimeOptions.toolResolvers` 传入，也可以之后调用 `runtime.registerToolResolver(...)` 注册：

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"

runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

其他 Factory 遵循相同的 subpath 规则：`createAttachmentToolResolver` 在 `nexum-ai/function-calling/attachment`，`createJsonToolResolver` 在 `nexum-ai/function-calling/json`；`createDocumentToolResolver`（`nexum-ai/function-calling/document`）匹配 PDF、DOC、DOCX、TXT 和 Markdown，而 `createPdfToolResolver` 只匹配 PDF。

工作规则：

- **按请求、按 Session 解析**：每次模型请求前，Runtime 执行已注册的 Resolver，只把匹配的 binding 暴露给当前 Session。附件上下文包含带点号的规范化 `extension`（如 `.csv`）、`mime`、`sizeBytes`、`status` 和标量 `metadata`（`receivedBytes`、`entryCount`、`errorCode`）；`permissions` 和 `parser` 字段在宿主额外传入 `toolContext` 时提供。预制 Factory 只匹配 `status === "ready"` 的附件。
- **定义与执行绑定**：每个 contribution 都把可序列化的 Tool 定义和 `execute` 绑定在一起。Core 的 Resolver Chain 会剔除非法 binding（缺少名称或 `execute` 函数），并在 `resolution.failures` 中返回 `errorCode: "invalid_contribution"`。
- **未配置数据源就不贡献工具**：所有预制 Resolver Factory 的 `dataSource` 参数虽可选，但一旦省略，Resolver 返回空列表，绝不会让模型看到调用时只会报「未配置数据源」的工具。`nexum-ai` 本身不内置 `SpreadsheetDataSourcePort` 实现；要使用 `spreadsheet_*` 工具，宿主需要在自己的工作簿存储上实现 `inspect` 和 `sample`。内部测试工作台注册了附件、CSV、JSON 和文档四类 Resolver，XLSX 内容由服务端解析后通过内置附件工具读取。
- **显式注册、无副作用**：导入 subpath 或创建 Resolver 实例不会修改任何 Runtime 或 Session 的工具目录。自定义 Resolver 可从 `nexum-ai/core/tools`（或 `nexum-ai/core`）导入 `createNexumToolResolverChain`、`NexumToolResolver` 和 `NexumToolResolveContext`，也可使用 `nexum-ai/function-calling/resolver` 的 `createNexumFunctionCallingToolResolver` 包装已有 Group（支持 `priority` 和 `executable` 开关）。

## 内置 Group 与默认基础工具

内置 Group 包括 `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`spreadsheet.readonly`、`filesystem`、`browser.readonly`、`shell` 和 `orchestration`。公共包不再发布重复的 Git、Web 或旧 Workspace Group；这不影响独立的 `nexum-ai/web` Runtime。

`filesystem` Group 只读，工具名为 `filesystem_read`、`filesystem_list`、`filesystem_search`，不会与 Application 默认基础文件工具冲突。Application Runtime 的默认 Session 工具目录另行提供 `read`、`write`、`delete`、`list`、`search`，作用域限定在 Session 工作目录内，并经过 Host Port 和 Permission Policy（`read`/`list`/`search` 映射为 `read` 权限，`write`/`delete` 映射为 `write` 权限）。旧 `edit` 只保留为兼容执行别名，不再出现在默认模型目录中。

Tool 定义和结果遵循可序列化协议；实现只接收抽象 capability Port，不直接依赖文件系统、数据库、HTTP 客户端或模型 SDK。

## Group 预注册、可见性过滤与同名优先级

宿主也可以用 `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)` 为指定 Session 预注册 Group，并通过 `runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)` 设置 Session 级 Group 可见性过滤。该过滤器只作用于预注册的 Function Calling Group；Resolver Chain 产出的 binding 自带执行器，不经过 Group 可见性过滤。

发生同名冲突时，Skill 声明的 Session Tool 保持原有的优先于全局工具的规则，且**宿主全局内置工具优先于同名的 Function Calling Group 或 Resolver 工具**。例如宿主配置了内置 `attachment_search` 和 `attachment_read` 时，即使 `createAttachmentToolResolver` 开始匹配 ready 附件，这两个工具的参数 schema 和执行入口也保持不变；不冲突的 `attachment_list`、`attachment_status` 等工具仍会正常加入目录。

CSV 提供有界的 `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate`，只接受结构化列、过滤器、分页游标和聚合 measures，不接受任意 SQL。大附件保留在 Session 级附件工作区，通过有界结果按需读取。

仓库内验证：`bun test --cwd packages/nexum-function-calling` 和 `bun run --cwd packages/nexum-function-calling typecheck`。
