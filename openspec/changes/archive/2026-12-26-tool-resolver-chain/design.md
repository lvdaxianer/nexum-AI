# Design

## Context

现有 Function Calling 已经有协议化 Tool、Group、Registry 和 Session Catalog，但附件能力仍通过局部的 Group 可见性判断接入。实现必须继续保持 Function Calling 与 Agent、UI、具体存储解耦，并兼容现有基础工具和 Session 级目录隔离。详见 `proposal.md` 与 `specs/tool-resolver-chain/spec.md`。

## Goals / Non-Goals

**Goals:**

- 在 Core 中提供通用 Resolver Chain、Resolve Context 和 Tool Contribution。
- 让每次模型请求得到新的、Session 隔离的临时 Tool Catalog。
- 让 Function Calling 通过 `csv`、`document`、`spreadsheet` 等 subpath 提供可复用 Resolver Factory。
- 让内置 Resolver 和外部 Resolver 使用同一套抽象，并保持明确注册。
- 保持工具定义和执行器在同一条解析结果中，避免“可见但不可执行”。

**Non-Goals:**

- Core 不判断文件后缀，也不内置 CSV/PDF/XLSX 业务分支。
- 本变更不实现 OCR、全文向量检索、压缩包解析器或新的上传 HTTP 接口。
- 本变更不改变基础 `read`、`write`、`delete`、`list`、`search` 的默认安全策略。

## Decisions

### 1. Resolver contract 放在 Core

Core 定义 `NexumToolResolveContext`、`NexumToolResolver` 和 `NexumToolContribution`，并负责链式执行、去重和 Catalog 生成。这样 Application 和 Function Calling 都依赖同一个抽象，Core 不需要认识 CSV 或 PDF。

备选方案是把抽象放到 Function Calling 包中，但会让不使用 Function Calling 的 Core 仍然依赖附件工具概念，也无法统一其他来源的动态工具。

### 2. Resolver 返回 Definition 与 Executor 的绑定结果

解析结果使用 Contribution，而不是只返回 Definition。模型只看到 Definition，Runtime 同时把 Executor 绑定到当前 Session Catalog。缺少 Executor 的贡献不会进入模型目录。

这样可以在注册阶段保持工具未注入，在请求阶段按需暴露，同时避免模型调用不存在的实现。

### 3. 内置和外部 Resolver 使用同一注册链

Runtime 初始化时由 Application 组装内置 Factory 生成的 Resolver，并可追加外部 Resolver。注册来源仅用于诊断和排序，不创建两套匹配协议。默认基础工具仍由现有默认 Catalog 提供，附件工具不因包导入自动出现。

### 4. subpath 只导出工厂和端口

Function Calling 根入口保持轻量；CSV、Document/PDF、Spreadsheet/XLSX 分别从稳定 subpath 导出。各 subpath 不在模块加载时执行解析、不访问文件、不修改全局状态，实际数据访问只能通过调用方提供的抽象 DataSource Port。

### 5. Resolver 错误隔离且不污染目录

单个 Resolver 的条件不匹配返回空贡献；Resolver 失败不应把半成品工具放入 Catalog。实现采用稳定的 resolver 失败结果或诊断边界，并保持其他独立 Resolver 可以继续解析，避免一个可选附件能力阻断基础工具。

## Risks / Trade-offs

- [重复 Tool 名称] → 使用显式 priority 和注册顺序去重，并在测试中固定结果。
- [附件状态变化导致目录变化] → 每次模型请求前重新解析，Session 只保留当前 Catalog 快照。
- [可见但不可执行] → Contribution 必须同时绑定 Definition 和 Executor，缺失实现时不暴露。
- [可选解析器增加启动成本] → subpath 保持独立，重型解析依赖由 DataSource 或具体实现按需加载。
- [Resolver 失败影响请求] → 附件 Resolver 失败只影响自身贡献，基础工具和其他 Resolver 继续工作。
