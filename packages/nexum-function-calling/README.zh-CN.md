# Nexum Function Calling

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

工具包在构建时默认打包导出，但不会自动向 Agent 注入 Tool。宿主必须显式为目标 Session 注册单个 Tool 或整个 Group。Tool 定义和结果遵循可序列化协议；实现只接收抽象 capability Port，不直接依赖文件系统、数据库、HTTP 客户端或模型 SDK。

内置 Group 包括 `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`filesystem`、`browser.readonly`、`shell` 和 `orchestration`。公共包不再发布重复的 Git、Web 或旧 Workspace Group。`filesystem` Group 只读；需要修改文件时，应使用受 Host 和 Permission Policy 保护的 Application 默认 `write`、`delete` 工具。

宿主可以预先注册全部 Group，并安装 Session 级可见性 resolver：CSV 解析为 `ready` 时显示 `dataset.csv`，JSON 显示 `dataset.json`，PDF/DOCX/Markdown/TXT 显示 `document.readonly`。解析中的附件或解析失败时只保留通用附件能力。导入包不会自动向 Agent 注入任何工具。

CSV 提供有界的 `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate`，只接受结构化列、过滤器、分页游标和聚合 measures，不接受任意 SQL。大附件保留在 Session 级附件工作区，通过有界结果按需读取。
