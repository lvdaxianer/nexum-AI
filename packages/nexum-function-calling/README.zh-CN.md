# Nexum Function Calling

Function Calling 通过单一公共包 `nexum-ai` 发布，不单独发布公开的 `@nexum/*` 包。

```bash
npm install nexum-ai
```

从稳定 subpath 导入协议优先的 Registry 或预制 Group：

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
```

工具包在构建时默认打包导出，但不会自动向 Agent 注入 Tool。宿主必须显式为目标 Session 注册单个 Tool 或整个 Group。Tool 定义和结果遵循可序列化协议；实现只接收抽象 capability Port，不直接依赖文件系统、数据库、HTTP 客户端或模型 SDK。

内置 Group 包括 `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`workspace.readonly`、`git.readonly`、`browser.readonly` 和 `web.readonly`。`workspace.write`、`git.write`、`shell`、`orchestration` 属于高风险 Group，必须显式授权 capability。

CSV 提供有界的 `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate`，只接受结构化列、过滤器、分页游标和聚合 measures，不接受任意 SQL。大附件保留在 Session 级附件工作区，通过有界结果按需读取。
