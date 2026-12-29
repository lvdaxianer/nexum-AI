# Proposal

## Why

Nexum 已有厂商无关的 Browser Runtime、MCP Registry 和本地 Playwright Backend，但 Browser 能力目前主要通过宿主代码直接绑定单一 Backend，用户不能在多个浏览器 Provider 之间自主选择，也不能在未做语义适配的 MCP 上使用原始工具。需要把 Browser 适配器注册、能力协商和工具暴露模式独立出来，同时保持未配置 Browser 时的 Agent 行为不变。

## What Changes

- 增加可配置的 Browser Adapter Registry，允许用户启用、选择和管理多个独立 Browser Adapter。
- 将 Browser Adapter 分为 Normalized Mode 和显式开启的 Passthrough Mode。
- 在 Normalized Mode 中只向模型暴露 Nexum 标准 Browser Tools，由 Adapter 翻译到底层 MCP 或浏览器 Backend。
- 在 Passthrough Mode 中允许用户把指定 MCP Server 的原始 Tools 暴露给模型，但不把原始工具混入标准 Browser Contract。
- 增加 Provider Capability Discovery，按当前选中的 Adapter 注册实际支持的工具，并对不支持的能力返回稳定错误。
- 首先实现 Playwright MCP 的 Browser Adapter；保留现有本地 Playwright Backend，并为 Chrome DevTools、Browserbase 和 browser-use 后续适配预留边界。
- Browser 未配置时不连接 MCP、不启动浏览器、不注册 Browser Tools，现有 Agent Tool Catalog 保持不变。
- 禁止默认自动切换 Adapter；切换、Passthrough 和高风险 Browser 能力必须由用户配置或权限策略明确允许。

## Capabilities

### New Capabilities

- `browser-adapter-selection`: 用户可配置 Browser Adapter、选择 Normalized/Passthrough 模式，并通过能力发现控制模型可见的 Browser Tools。

### Modified Capabilities

- `browser-runtime`: Browser Runtime 从单一绑定扩展为用户选中的 Adapter，仍然复用既有 Session、Page、Observation、权限、Artifact 和事件契约。
- `session-tool-runtime`: Session Tool Catalog 根据 Browser 配置和 Adapter 能力按 Session 懒加载标准 Browser Tools或显式授权的原始 MCP Tools。

## Impact

- Protocol：新增 Adapter 配置、模式、能力和选择状态的稳定类型。
- Core：新增 Browser Adapter Registry、选择策略和能力协商 Port；复用现有 `NexumBrowserBackend` 契约。
- Integrations：新增通用 MCP Browser Adapter 基础和 Playwright MCP 适配实现。
- Application：按配置懒加载 Browser Module，并把标准或 Passthrough Tool 注册到 Session Tool Runtime。
- Tests：增加 Core、Application、Integrations 和 MCP Tool Catalog 的 TDD 测试；运行受影响包测试、类型检查和根目录 `bun run check`。
- 运行时依赖：Browser Provider 仍然只通过 Integration/Adapter 接入，Core 和 Protocol 不依赖具体浏览器厂商。
