# Design

## Context

当前 Application 的默认 Tool Registry 直接定义 `read`、`write`、`edit` 和 `shell`，而 Function Calling 包另外定义了带 `workspace_` 前缀的文件工具。Session Tool Runtime 已经可以在每次模型请求前解析目录，但目前不会根据当前 Prompt 的附件资源引用筛选已经注册的附件专用 Group。

本设计遵循 proposal 和 delta specs：基础文件操作属于宿主默认能力；CSV、JSON、文档和浏览器属于可组合的协议化 Group；Git、Web 和旧 Workspace Group 不再作为 Function Calling 公共模块。

## Goals / Non-Goals

**Goals:**

- 让默认模型目录稳定提供 `read`、`write`、`delete`、`list`、`search`。
- 复用现有 Session workspace 边界、Permission Policy 和 Host Adapter，避免文件操作绕过安全边界。
- 让附件专用 Group 根据 Prompt 中已解析的附件状态，在每次模型请求前按 Session 过滤。
- 保持 Function Calling 包的协议优先、Port 解耦和 subpath 导出。
- 删除 Git、Web 和旧 Workspace Function Calling 公共导出，并同步中英文包文档。

**Non-Goals:**

- 不删除 `nexum-web` Runtime、浏览器 Runtime 或现有 Web 相关 HTTP 能力。
- 不在本变更中实现 XLSX 的独立结构化查询 Group；XLSX 继续使用现有文档解析结果，后续再增加 `spreadsheet` capability。
- 不在模型生成中途修改工具目录；工具目录只在下一次模型调用前重算。
- 不把 Shell 命令包装成新的文件工具；Shell 继续由宿主权限模型单独控制。

## Decisions

### 1. 基础工具保留在 Application 默认目录

默认 `read`、`write`、`delete`、`list`、`search` 继续由 Application 的 `NexumToolRegistry` 暴露，因为它已经负责 Session workspace、Host Adapter、Permission Policy、Sandbox 和旧模型 Tool 兼容。Function Calling 包新增同等协议契约的 `filesystem` Group，供其他 Host 显式注册，但不让 Application 同时向一个模型目录暴露两套同义工具。

基础工具的安全映射如下：

```text
read/list/search -> read 权限
write/delete     -> write 权限
```

`edit` 保留执行兼容分支，映射到 `write`，但从默认模型定义中移除，避免模型同时看到 `write` 和语义相同的 `edit`。

### 2. 动态能力使用可见 Group 过滤，而不是重复注册

测试和宿主可以预先注册所有可用的附件 Group；Runtime 不重复注册或在模型执行过程中修改 Registry，而是在 `resolveCatalog` 时根据：

- `attachment.readonly` 始终可见；
- `status === "ready"` 的附件名称和 MIME；
- CSV、JSON、文档的匹配结果；

计算本次 Session 的可见 Group ID。执行前的 `allowedNames` 使用同一份过滤结果，因此隐藏的 Tool 即使被伪造调用也不会执行。

### 3. 附件状态取自本次 Prompt 的资源引用

Core 已经在 Prompt 输入和历史消息中保留 `NexumAttachmentResourceRef`。扩展 Tool Catalog Resolver 输入，把本次 Prompt 的资源引用传到 Session Tool Runtime；这样动态选择不会重新读取完整附件，也不依赖具体 Server Store。

动态判断只使用 `attachmentID`、`name`、`mime`、`status` 和安全摘要字段。解析中或失败的附件只保留通用附件工具，避免模型调用不存在的专用 Port。

### 4. Git/Web/Workspace 的清理只作用于 Function Calling 公共模块

删除 `packages/nexum-function-calling/src/git.ts`、`web.ts` 和 `workspace.ts` 的导出与发布 subpath；删除相关测试和 README 说明。`packages/nexum-web`、Application 中已有的 Web Runtime 绑定以及浏览器 Runtime 不在删除范围内。

### 5. 动态过滤能力由 Test/Host 显式启用

Function Calling 包导入仍然不自动注入任何工具。`NexumTestFunctionCallingToolGroups` 继续默认注入所有保留 Group 以覆盖测试；开发工作台额外启用附件动态过滤，验证真实上传流程在 CSV/PDF 解析完成前后看到不同目录。其他 Host 通过 Session Tool Runtime 的显式 resolver/visibility 配置复用同一机制。

## Risks / Trade-offs

- [模型在第一次请求中看不到仍在解析的 CSV/PDF 工具] → 保留 `attachment_status`，解析完成后下一次请求重新解析目录；不在当前流中热更新。
- [旧客户端仍调用 `edit`] → 保留兼容执行分支和权限别名，但不再把 `edit` 放入新默认目录。
- [删除 Git/Web/Workspace subpath 造成公开包破坏性变化] → 在 README 和发布入口明确 BREAKING 变化，并通过公开 subpath 测试阻止旧入口悄悄残留。
- [基础文件搜索遍历过大] → Host Adapter 对路径、文件数量、单文件读取和结果字节设置硬上限；超限返回带截断标识的稳定结果。
- [动态目录与执行目录不一致] → 目录解析和执行共享 Session Catalog 的 `allowedNames`，每次移除能力时同时撤销可执行绑定。

## Migration Plan

1. 先新增失败测试和 OpenSpec 任务，再实现基础文件 Host 能力与协议化 filesystem Group。
2. 更新 Application 默认目录，保留 `edit` 兼容执行但移除其模型定义。
3. 扩展 Core 的 Tool Catalog Resolver 输入，把附件资源引用传入 Runtime。
4. 添加按附件类型过滤 Group 的 Runtime 能力，并在开发工作台启用。
5. 删除 Function Calling 的 Git/Web/Workspace 源文件、导出、subpath、测试和双语文档。
6. 运行受影响包测试、全量 `bun run check` 和公开包验证。

回滚时可以恢复旧公开 subpath 和 `edit` 默认定义；动态过滤关闭时仍可显式注册并执行附件 Group，不影响已有附件资源存储格式。
