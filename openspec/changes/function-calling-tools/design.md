# Design

## Context

See `proposal.md` for the motivation and user-visible scope. 当前 Runtime 已有统一的 Session Tool Runtime，但预制工具、MCP 工具和插件工具需要继续共享同一个 Function Calling shape；附件资源已有分块上传和有界文本读取，却会在 CSV 结构化查询时退回到一次性全文解析。

发布仓库只允许一个公共 `nexum-ai` 包，workspace 包保持内部；因此 `nexum-function-calling` 作为内部实现包，最终通过 `nexum-ai/function-calling/...` subpath 发布。Runtime 依赖方向保持 Protocol → Core/Application → Server，预制工具不能反向依赖 Agent Loop 或 UI。

## Goals / Non-Goals

**Goals:**

- 以协议定义 Tool、Tool Group、Invocation、Result、Error 和来源引用。
- 让工具包默认参与构建和发布，但不默认注入任何 Agent Catalog。
- 支持宿主显式注入单个 Tool 或完整 Tool Group，并保持 Session 隔离。
- 为 100 MiB 以内 CSV 提供 Schema、抽样、结构化过滤、游标分页和聚合。
- 通过抽象数据源 Port 连接附件、工作区或未来对象存储，不绑定具体存储实现。
- 修复中文文件名上传、100 MiB 附件上限以及过期的 20 MB UI 文案。

**Non-Goals:**

- 不在本次变更中让所有 Tool 自动注入 Agent。
- 不在第一版开放任意 SQL、Shell、工作区写入或 Git 写入能力。
- 不把完整 CSV、完整附件或服务器绝对路径放进模型上下文或 Tool 结果。
- 不改变现有 MCP、Plugin 和 Session Tool 的持久化语义，只接入共同契约。
- 不把 `@nexum/*` workspace 包变成独立公共发布包。

## Decisions

### 1. Protocol contracts live in `nexum-protocol`

在 Protocol 定义可序列化的 Tool DTO、JSON Schema、Invocation、Result、Error、Citation、Group safety 和 source identity。这样 HTTP、MCP、进程内调用和模型适配器可以复用同一契约；Core 只保留已有的通用执行端口，不让 Protocol 依赖运行时实现。

备选方案是把所有契约放进 `nexum-function-calling`，但会让 Server、MCP 和 Agent Runtime 之间出现重复 DTO 或直接依赖工具实现，因此不采用。

### 2. `nexum-function-calling` uses abstract capability ports

内部工具包只提供 Tool definitions、Group factories、Registry 和抽象 Port。CSV Tool 依赖 `CsvDataSource`，附件 Tool 依赖 `AttachmentDataSource`，Workspace/Git/Browser/Web Tool 依赖各自的能力 Port。Application 负责把真实 Runtime 适配器绑定到这些 Port。

这样同一个 `csv_query` 可以运行在附件资源、对象存储或数据库后端之上，也能在单元测试中使用内存数据源，而不改变 Agent 或协议。

### 3. Public exports are generated from the single `nexum-ai` package

在现有 `script/nexum-package.ts` 的 public entry registry 增加 Function Calling 根入口及 Group subpaths，例如 `./function-calling`、`./function-calling/csv`、`./function-calling/attachment`。构建脚本继续生成 JavaScript 和 `.d.ts`，发布验证脚本检查每个 subpath 指向 `dist`，而不是源码。

内部 workspace 仍使用 `@nexum/function-calling`，但外部文档和 consumer 只能使用 `nexum-ai/function-calling/...`，以遵守单一公共包策略。

### 4. Explicit registration is the only injection path

Registry 默认为空，提供 `registerTool` 和 `registerGroup` 两种组合方式，并在注册时检查重复 ID、Group safety、所需 Port 和来源信息。Session Tool Runtime 在解析模型目录时只合并显式注入或已有显式 workflow catalog 中的 Tool；安装或导入工具包本身不改变默认目录。

只读 Group 可以由宿主按附件存在条件注入；`workspace.write`、`git.write`、`shell` 和 `orchestration` 即使被构建和导出，也必须由宿主单独授权。

### 5. CSV uses streaming, bounded structured operations

CSV 资源上传仍使用现有 8 MiB 分块和 Session 隔离，但 CSV ready 过程不再以完整 `readFile()` 作为结构化查询前提。解析器读取表头和有限样本，生成列类型、样本和行/字节检查点；查询按流式扫描或检查点恢复，结果限制行数、字节数、分组数和执行时间。

第一版使用结构化过滤和聚合 DTO，不接受 Agent 直接提交任意 SQL。分页使用带资源 ID 和 Session 绑定的游标，避免跨资源重放；CSV 查询结果只包含行、聚合值和来源元数据。

### 6. Attachment limits are separated by transport purpose

资源文件默认单文件限制统一为 100 MiB；ChatSurface 一次最多 10 个附件、合计 256 MiB。图片仍然有 20 MiB 的内联多模态限制，小文本仍受 64 KiB/8,000 Token 内联阈值约束。超过内联阈值的 CSV、文档和压缩包进入资源上传，不进入 Base64 Prompt。

### 7. Upload idempotency keys use ASCII-safe identity material

上传幂等键保留 Session、文件名、大小和修改时间的稳定身份，但文件名先编码为 Header 安全的 ASCII 字符串，避免中文文件名触发 Fetch `RequestInit.headers` 的 ISO-8859-1 错误。该变更不改变服务端幂等和断点续传语义。

## Risks / Trade-offs

- [Risk] 100 MiB CSV 的全表扫描仍可能耗时较长 → 使用流式读取、执行超时、取消信号和有界返回；不把完整文件放入内存或上下文。
- [Risk] CSV 类型推断可能受脏数据影响 → 返回推断类型和样本，遇到冲突保守降级为字符串，不静默转换用户数据。
- [Risk] Tool Group 导出很多但默认不注入，宿主容易忘记注册 → 提供显式 Group 常量、注册示例和 catalog 检查，不改变安全默认值。
- [Risk] 发布入口新增后可能遗漏声明或 tarball 内容 → 扩展 `verify:nexum`、consumer import 和多语言文档检查。
- [Risk] 现有 attachment-context 规格的 20 MiB 文案与新 256 MiB 批次语义冲突 → 同步更新 Protocol/Server/ChatSurface 校验、文案和测试，明确图片限制仍为 20 MiB。

## Migration Plan

1. 先发布协议契约、内部工具包和 public subpath，但保持默认 Tool Catalog 为空。
2. 将附件默认上限和 ChatSurface/Server 校验同步切换到 100 MiB、10 个和 256 MiB。
3. 接入附件资源 Port 和 CSV 流式数据源，按显式 Group 逐步启用 `attachment.readonly` 与 `dataset.csv`。
4. 现有仅使用 `attachment_search`/`attachment_read` 的调用保持兼容；新的 CSV Tool 是增量能力。
5. 如 CSV 引擎或 Tool Group 出现问题，可关闭宿主侧 Group 注入；不需要回滚协议或删除已上传资源。

## Open Questions

无。Tool 契约、Subpath 归属、默认注入策略、CSV 查询边界和附件限制已经在提案及本设计中确定。
