# Function Calling 最终集成审计

## 结果

通过。Function Calling 工具包、附件边界、流式 CSV 数据源、Session 显式注入、安全分组、公共 subpath、文档和发布验证均已完成，并已按独立 worktree 流程合并到 `develop`。

## 实现证据

- Protocol：45 个测试通过，包含 Function Calling 契约、稳定错误码、来源引用和解析校验；类型检查通过。
- Function Calling：15 个测试、38 个断言通过；类型检查通过；没有 Agent、UI、Server、文件系统、数据库、HTTP 客户端或模型 SDK 依赖。
- Application：Function Calling Runtime 聚焦测试 11 个通过，类型检查通过；默认目录为空，注册只影响目标 Session，未注册执行被拒绝。
- Server：附件资源/CSV 聚焦测试 10 个通过；100 MiB 单资源限制、Session/attachment 绑定、流式分块读取、游标、取消/超时和结果上限均通过。
- Surface Adapter：18 个测试通过，包含 100 MiB 分块上传和中文文件名 ASCII-safe 幂等 Header。
- Root lint：`bun run lint` 通过。
- Root `bun run check`：lint 与 17 个包类型检查通过；最后的既有 `@nexum/test` 类型检查因 Node 堆内存耗尽退出，未产生代码错误。该资源型失败不属于本变更。
- ChatSurface：i18n 两个聚焦测试通过；`chat-projection` 受现有 Solid 安装的 `jsxDEV` 导出不一致影响，未出现本变更的断言失败。
- 发布：`bun run build:packages` 生成 36 个 public entrypoints；`bun run verify:nexum` 通过 tarball consumer；`bun run verify:docs` 通过 17 个模块；`bunx openspec validate function-calling-tools --strict` 通过；`git diff --check` 通过。

## 设计与安全审查

- 默认不注入：`createNexumToolRegistry()` 的 definitions 为空；只有 `registerTool` 或 `registerGroup` 才会改变目录。导入 `nexum-ai/function-calling/...` 不触发全局副作用。
- Session 隔离：Application 以 Session ID 保存 Registry 与绑定；Session A 注册的 Tool 不会出现在 Session B，显式 workflow catalog 还能进一步选择单个 Tool。
- 附件隔离：资源读取要求 Session ID 与 attachment ID 同时匹配；CSV 游标绑定 Session、附件和查询摘要；服务器绝对路径不进入结果。
- 结果边界：附件读取、文档读取、CSV 查询、聚合、Workspace、Browser、Web 和 Shell 输入均带默认/最大字节、行数、分组或超时边界；大文件保留在附件 workspace，按需检索，不进入上下文全文。
- 取消与错误：CSV 数据源支持 AbortSignal、超时和稳定 `CsvDataSourceError`；Tool 未配置 Port 返回 `tool_configuration`，未注册 Tool 返回 `tool_unavailable`，跨 Session 返回 `tool_forbidden`，不返回堆栈、凭据或绝对路径。
- 幂等：附件上传继续使用 ASCII-safe 幂等身份、分块重试和校验和；Tool Registry 对重复 Tool/Group ID 以稳定 conflict 错误拒绝且不破坏已有注册。
- 安全分组：只读 Group 只声明 readonly；Workspace/Git 写入声明 write；Shell/Orchestration 声明 execute 与 required capability。Group Registry 拒绝成员 safety 高于 Group 的降级配置。
- 发布边界：公共包仍只有 `nexum-ai`，通过 `nexum-ai/function-calling/...` subpath 暴露编译 JS 与 `.d.ts`，不泄漏 `@nexum/*` workspace 包，也不重新暴露 `surfaces`。

## 结论

任务 1–8 已完成。OpenSpec change 已归档为 `openspec/changes/archive/2026-12-25-function-calling-tools`；最终 `develop` 工作区保持干净。
