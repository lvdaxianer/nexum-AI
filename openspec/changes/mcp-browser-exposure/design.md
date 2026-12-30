# Design

## Context

现有 Core 已提供 `McpRegistry`/`McpPort`，Application 的 `local-tools.ts` 已能从已连接 MCP Server 发现工具、生成 `mcp__<server>__<tool>` 名称并执行 `callTool`。MCP 注册、连接、OAuth、凭据和 Global/Session Scope 已有独立生命周期。本次设计不得复制这些能力。

当前 Browser Runtime 仍以单个 `NexumBrowserBackend` 为入口，Browser Adapter contract 和三类 Adapter 文件在当前 `browser-use` HEAD 中缺失，必须先恢复并与现有 Protocol/Core 类型重新对齐。现有 Browser 规范要求 Browser opt-in、能力过滤、Session ownership、stale observation 和无隐式 fallback。

## Goals / Non-Goals

**Goals:**

- 让一个已注册 MCP Server 同时可以被普通 MCP Passthrough 使用，或被明确选择的 MCP-backed Browser Adapter 使用。
- 保持 `McpRegistry` 为 MCP 的唯一注册、连接、凭据和 Scope 来源。
- 让 Normalized 模式只向模型暴露 `browser_*`，让 Passthrough 保留 `mcp__*` 身份。
- 让 Chrome DevTools、Browserbase 等非 MCP Provider 继续通过原生 Browser Adapter 接入。
- 保持 Browser 配置可选、Session/Workspace 隔离、无隐式 fallback 和安全凭据边界。

**Non-Goals:**

- 不把所有 MCP 自动转换成 Browser Contract。
- 不让 Core 依赖某个 MCP Provider 的原始工具名或脚本语义。
- 不新建 Browser 专用 MCP Registry、OAuth 管理器或 MCP Connector。
- 不改变普通 MCP 注册 API、普通 MCP 工具的默认命名空间和现有生命周期。
- 不在本次变更中实现任意未适配 MCP 的语义推理或自动 Schema 映射。

## Decisions

### 1. MCP Registry 作为唯一来源

保留 `McpRegistry`/`McpPort` 作为唯一 MCP 事实来源。Passthrough 复用现有 MCP Tool Catalog；MCP-backed Adapter 只接收 `McpPort`、`serverID` 和 `scope`，通过 `listTools`/`callTool` 调用同一注册对象。

选择这一方案是为了避免重复连接、重复 OAuth、凭据分叉和 Scope 不一致。替代方案是让每个 Browser Adapter 自己连接 MCP，但会破坏现有 MCP 生命周期和注册幂等性，因此不采用。

### 2. Browser Selection 位于 Application，而不是 MCP Core

MCP Core 只描述通用 Server 和 Tool 生命周期。`BrowserSelection` 由 Protocol 定义可序列化形状，由 Application 解释 `mode`、`adapterID`、`serverID` 和 `scope`。这样 MCP Server 仍然可以被普通 Agent 使用，不需要知道它是否被 Browser 选中。

### 3. 统一 Adapter Registry，区分 MCP-backed 与 Native Adapter

Browser Adapter 统一产出 `NexumBrowserBackend`，但来源分为两种：

- MCP-backed：如 `browser-use-mcp`，从已有 `McpPort` 调用注册好的 Server。
- Native：如 Chrome DevTools、Browserbase，使用各自的 Transport，不进入 MCP Registry。

两者都必须声明稳定 Adapter ID 和 capabilities；选择后只初始化一个来源，不允许自动切换。

### 4. Tool Catalog 分层

普通 MCP Tool Catalog 继续产生 `mcp__*` 工具。Browser Normalized Catalog 由 Browser Tool Runtime 根据 Adapter capabilities 产生 `browser_*` 工具。Browser Passthrough 只选择并复用 MCP Tool Catalog 的原始定义，不生成别名。

为避免逻辑分叉，把当前 `local-tools.ts` 中的 MCP discovery/binding 逻辑抽取为可按 Session 和 Server filter 复用的模块；普通 MCP 默认行为保持不变，Browser selection 只限制 Browser binding 的可见范围。

### 5. 权限和凭据边界不合并

Passthrough 使用通用 MCP Tool Permission，并保留 `mcp://<server>/<tool>` 的资源身份；Normalized 使用 Browser action/resource 分类和 stale observation 策略。两种路径都只传 `credentialRef`，真实凭据只在现有 Credential/Transport 边界注入。

### 6. 先恢复基线，再逐步扩展

先从历史实现恢复三个 Adapter 和测试，确认它们与当前 HEAD 的 Protocol/Core API 对齐；再新增 Selection、Catalog 过滤和模式隔离。这样可以把“合并删除造成的回归”和“新架构行为”分开验证，避免用新代码掩盖基线损坏。

## Risks / Trade-offs

- [历史合并删除了 Adapter 文件] → Task 1 先做文件、导出、测试和依赖审计，并用真实全量测试确认恢复，而不是只看 Git 历史。
- [普通 MCP 默认注入与 Browser Passthrough 可能重复] → 统一使用 `mcp__*` binding/source，Browser selection 不复制连接；Catalog 层明确去重和冲突策略。
- [同一 MCP Server 被多个 Session 使用] → 所有调用继续携带 `serverID`、Scope 和 caller Session ID，禁止跨 Session spoofing。
- [MCP 原始工具语义不稳定] → Passthrough 不做语义假设；只有显式注册的 Adapter 才能进入 Normalized 模式。
- [Adapter capability 不完整] → Catalog 按 capability 过滤，调用时再次校验，并返回稳定 unsupported 错误，不 fallback。
- [Browser 和 MCP 关闭顺序竞争] → Browser Runtime 只关闭自己拥有的 Page/Browser Session；MCP Registry 保持自己的连接生命周期，Session cleanup 通过既有 Application hook 协调。

## Migration Plan

1. 在独立 task worktree 中恢复并验证现有 Browser Adapter 文件。
2. 增加 Protocol/Core/Application 的 Selection 和 Adapter Registry contract，保持旧的直接 Backend 注入方式兼容。
3. 将 MCP-backed Browser Adapter 改为引用 `McpPort`，并接入 Application composition。
4. 增加 Passthrough/Normalized catalog 测试和安全测试。
5. 更新文档、运行四个受影响包全量测试、根检查和 OpenSpec strict validation。
6. 若任一任务需要回滚，只回滚对应 task merge；普通 MCP Registry 和现有 MCP 配置存储不需要迁移。

## Open Questions

无。普通 MCP 默认工具是否全部可见继续沿用现有行为；Browser Passthrough 的 Server 选择只影响 Browser binding，不改变 MCP Registry 的通用注册语义。
