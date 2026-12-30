# Proposal

## Why

当前 Runtime 已经具备统一的 MCP Registry、连接生命周期、Tool Catalog 和 Session Scope，但 Browser 使用路径仍将“原始 MCP 工具”与“统一 Browser Contract”混在一起，且 Browser Adapter 资源在最近的合并后出现了实现与归档状态不一致。需要明确同一 MCP 注册同时支持 Passthrough 和 Normalized 两种消费方式，避免重复实现 MCP 基础设施，也避免未适配的 MCP 被错误转换成 Browser 工具。

## What Changes

- 保留现有 `McpRegistry`、`McpPort`、MCP Connector、Credential Store 和 Scope 作为唯一 MCP 注册与连接入口。
- 将 Passthrough 定义为现有 MCP Tool Catalog 的显式使用方式：模型继续看到 `mcp__<server>__<tool>`，调用继续经过现有 MCP ownership 和 Permission 检查。
- 增加 Browser Selection Contract，明确 `passthrough` 与 `normalized` 两种模式，并要求 Browser 能力显式配置后才初始化。
- 增加 Browser Adapter Registry；Normalized 模式通过 Adapter 暴露统一 `browser_*` 工具，Passthrough 模式不经过 Adapter。
- 让 MCP-backed Browser Adapter 通过现有 `McpPort` 引用已注册 Server，不自行创建第二套 MCP 连接或认证流程。
- 恢复并重新验证 Chrome DevTools、browser-use MCP 和 Browserbase Adapter；其中 Chrome DevTools 和 Browserbase 继续使用各自原生 Transport，不强行注册成 MCP Server。
- 按 Session/Workspace 过滤工具目录，禁止隐式 Adapter fallback、工具名推断和跨 Session MCP 调用。
- 补充 Adapter 选择、Passthrough、Normalized、凭据边界、工具重名、生命周期和回归测试，并更新中文模块文档。

## Capabilities

### New Capabilities

- None. 本次变更复用现有 MCP Registry 和 Browser Runtime 能力，不引入新的独立领域能力。

### Modified Capabilities

- `browser-adapter-selection`: 增加 Passthrough 与 Normalized 的明确选择关系，并规定 MCP-backed Adapter 必须引用现有 MCP 注册。
- `browser-runtime`: 增加 Browser Selection、MCP-backed Adapter 生命周期和未配置时不产生 Browser 副作用的约束。
- `session-tool-runtime`: 规定原始 MCP Passthrough 与统一 Browser Tool 的目录边界、Session Scope 和冲突处理。

## Impact

- 影响 `packages/nexum-protocol` 的 Browser Selection 类型和稳定错误码。
- 影响 `packages/nexum-core` 的 Browser Adapter contract/registry；不改变 MCP Registry 的职责边界。
- 影响 `packages/nexum-application` 的 Browser composition、MCP Tool Catalog 和 Session Tool Catalog。
- 恢复或新增 `packages/nexum-integrations` 的 Chrome DevTools、browser-use MCP、Browserbase Adapter。
- 影响 Browser/MCP/Application/Core/Integrations 文档和四个包的测试。
- 不改变现有普通 MCP 注册 API；不要求用户为直接 Passthrough MCP 编写 Adapter。
