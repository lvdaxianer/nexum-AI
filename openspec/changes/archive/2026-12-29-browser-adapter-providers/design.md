# Design

## Context

当前仓库已经有 Protocol 层的 Browser Session/Page/Observation/Action 契约、Core 层的 `NexumBrowserBackend` 和 `NexumBrowserController`、Application 层的可选 Browser Runtime，以及 Integration 层的本地 Playwright Backend。仓库也已有支持 HTTP/stdio、Global/Session scope、工具发现和 `tools/call` 的 MCP Registry 与 Session Tool Runtime。

本变更复用这些边界，不重新创建 Browser Runtime，也不让 Core 依赖 Playwright 或某个 MCP SDK。新增能力只负责在现有 Browser Contract 上管理多个用户选择的 Adapter，并把选中的 Adapter 能力安全地投影到 Agent Tool Catalog。

## Goals / Non-Goals

**Goals:**

- 让 Browser 成为显式配置的可选模块；无配置时不产生浏览器或 MCP 副作用。
- 让用户按稳定 Adapter ID 选择标准化 Browser Provider，并让 Session Tool Catalog 只暴露实际可用能力。
- 让 Normalized Mode 复用现有 Browser Contract，让 Passthrough Mode 复用现有 MCP Tool Contract。
- 首先支持 Playwright MCP 的标准化映射，并保留本地 Playwright Backend 的兼容路径。
- 保持 Session/Workspace ownership、PermissionPolicy、ArtifactStore、EventSink、MCP scope 和凭据边界不变。

**Non-Goals:**

- 本阶段不实现 Chrome DevTools、Browserbase 或 browser-use 的专用语义 Adapter。
- 不默认开放任意 JavaScript evaluation、Cookie/Storage 跨 Workspace 复制或自动读取环境变量凭据。
- 不让模型自主更换 Adapter，也不在不同 Adapter 之间自动迁移登录态。
- 不增加新的公开 Browser HTTP route；现有实验性 Browser API 继续使用统一 Runtime Contract。

## Decisions

### 1. 复用现有 `NexumBrowserBackend` 作为 Adapter 执行端口

Adapter 的最终产物仍然是 `NexumBrowserBackend`，由现有 `NexumBrowserController` 负责 Session/Page 生命周期、ownership、stale observation、权限和事件。新增的 Adapter 层只负责：描述 Provider、创建 Backend、声明能力和关闭底层资源。

备选方案是让每个 Adapter 自己实现 Session/Permission/Artifact。放弃原因是会复制现有安全边界，并让不同 Provider 产生不同的 Browser 语义。

### 2. Core 只定义 Provider-neutral Registry 和 Selection

Protocol 定义可序列化的 Adapter ID、模式、能力和选择配置；Core 定义 Adapter Registry、选择策略和 Provider Factory Port；Integration 提供 Playwright MCP 以及未来其他 Provider 的具体 Factory。Core 不导入 Playwright、MCP transport 或 Chromium 类型。

Provider 注册采用稳定 ID。一次 Runtime 可以注册多个 Adapter，但只初始化当前配置选择的 Normalized Adapter。用户改变选择后，由上层重新创建或显式重载 Browser Runtime，不在活动 Session 中隐式替换 Backend。

### 3. Normalized 与 Passthrough 分成两条工具路径

Normalized Mode 通过 `NexumBrowserBackend` 进入现有 `createNexumBrowserToolRuntime`，模型只看到 `browser_snapshot`、`browser_navigate` 等 Nexum Tool 定义。Playwright MCP Adapter 将这些动作映射到已连接 MCP Server 的工具，并把结果转换回 Protocol Observation/ActionResult/Artifact shape。

Passthrough Mode 不伪装成 Browser Backend，而是复用现有 MCP Registry 和 Session Tool Runtime，把用户明确选择的 MCP Server 原始 Tools 作为 MCP 来源 Tool 注册。这样任意 MCP 可以先使用原始模式，语义适配只为需要稳定 Browser Contract 的 Provider 实现。

### 4. 能力发现决定工具目录，不用工具调用时才失败

每个 Adapter 提供 descriptor 和 capabilities。Application 在注册 Session Tool Catalog 前完成选择和能力协商，只注册当前能力支持的 Browser Tools。若工具依赖动态能力或能力在连接后失效，执行返回 `browser_unsupported_capability`，并通过现有安全 Tool failure/event 边界报告。

备选方案是始终注册完整工具、执行时再返回错误。放弃原因是模型会反复调用确定不可用的工具，且工具目录会误导模型。

### 5. 用户选择优先，Fallback 默认关闭

Browser 配置包含 `enabled`、选中的 Adapter ID、模式、MCP Server scope 和 `allowAutoFallback`。默认 `allowAutoFallback` 为 false。未选中 Adapter 不接收动作；选中 Adapter 不可用时返回稳定错误。只有用户显式允许并提供候选 Adapter 时，系统才可执行受策略约束的 fallback，并在结果中标明实际执行 Adapter。

### 6. MCP 凭据和生命周期复用现有边界

Playwright MCP Adapter 只引用已注册 MCP Server ID，通过现有 Credential Store/OAuth 流程建立连接，不把 token、Cookie、Authorization header 或密码放进 Browser Adapter 配置。Session scope 的 MCP 连接跟随 Session cleanup；Browser Session 继续按 Workspace/owner Session 隔离。

### 7. 测试使用 Fake MCP Transport，真实浏览器保持在 Integration 闭环

Core 和 Application 使用纯内存 Adapter/Backend 测试选择、能力、禁用和工具目录；Integration 使用 Fake MCP RPC transport 测试 `tools/list`、`tools/call`、参数映射、结果转换和关闭。现有本地 Playwright fixture 继续验证 Browser Contract，避免测试依赖远程 MCP 服务或真实登录态。

## Risks / Trade-offs

- [Risk] 不同 MCP 的工具参数和返回 shape 不一致 → [Mitigation] Provider-specific mapping 只存在 Integration Adapter，Core 只接收统一 Backend Contract；未适配的 MCP 使用 Passthrough。
- [Risk] 多个 MCP 暴露同名原始 Tool → [Mitigation] Passthrough 复用现有 scoped Tool identity 和 deterministic catalog resolution，不将其混入标准 Browser Tool namespace。
- [Risk] Adapter 连接失败导致模型看不到工具 → [Mitigation] Tool Catalog 只暴露已连接且能力已确认的工具，并返回可诊断的安全失败状态。
- [Risk] Browser Adapter 读取用户登录态 → [Mitigation] 复用 Workspace/Session ownership、MCP scope、Credential Store 和 Browser PermissionPolicy，禁止跨 Workspace 隐式复用。
- [Risk] 用户以为选中 Adapter 后系统会自动迁移 Session → [Mitigation] Adapter ID 和 capability identity 进入运行时状态，切换需要显式重载，并默认不迁移 Cookie/Storage/Profile。

## Migration Plan

1. 在不改变现有 `options.browser` 行为的前提下，新增 Adapter Registry 和单 Adapter compatibility binding。
2. 将现有本地 Playwright Backend 注册为内置 Adapter，验证旧调用路径仍然产生相同 Browser Contract。
3. 增加 Playwright MCP Adapter 和显式 Passthrough 注册，默认保持 Browser disabled。
4. 完成 Core/Application/Integration 测试后，启用配置驱动的标准 Browser Tool Catalog。
5. 如 Adapter 机制需要回滚，移除 Browser Adapter 配置即可回到无 Browser Runtime 或现有直接 Backend 绑定，不影响普通 Agent Session。

## Open Questions

无。Chrome DevTools、Browserbase 和 browser-use 的能力映射属于后续独立 Adapter 变更，不影响本阶段的 Contract、选择策略或任务拆分。
