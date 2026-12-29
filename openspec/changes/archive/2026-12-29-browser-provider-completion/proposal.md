# Proposal

## Why

当前 Nexum 已能通过 Playwright MCP 使用基础 Browser Contract，但 Network/Console、受控 request、登录态和 Profile 边界尚未统一，Chrome DevTools、browser-use、Browserbase 也不能作为可选择的标准化 Adapter 使用。现在补齐这些边界，可以让不同浏览器 Provider 共享同一套 Session、Permission、Artifact 和 Tool Catalog 语义，同时保留未适配 MCP 的原始 Passthrough 能力。

## What Changes

- 扩展 Browser Protocol，增加 Network/Console 诊断、受控 request、credentialRef 登录和 Profile capability/error。
- 扩展 Core Browser Port/Controller/Permission/Artifact 边界，统一处理 ownership、URL allowlist、超时、body 上限和敏感数据脱敏。
- 扩展 Application Browser Tool Runtime，按 Adapter capability 暴露标准诊断、request 和 login tools。
- 增加 Chrome DevTools、browser-use MCP 和 Browserbase 三个独立 Normalized Adapter。
- 增加跨 Provider conformance tests，验证 capability、stale observation、Session cleanup、Passthrough 和禁止隐式 fallback。
- 修复 Application 全量测试中的 Web binding timeout 和 LocalForkAdapter 事件契约失败。
- 更新 Browser/MCP 配置文档，完成凭据泄漏扫描、全量验证和 OpenSpec 归档。

## Capabilities

### New Capabilities

无。新增行为属于现有 Browser Runtime、Adapter Selection 和 Session Tool Catalog 边界。

### Modified Capabilities

- `browser-runtime`: 增加 Network/Console、request、login、Profile capability，以及敏感数据和远程 Provider 生命周期约束。
- `browser-adapter-selection`: 增加三个标准化 Provider 的选择、能力协商和不自动 fallback 约束。
- `session-tool-runtime`: 增加新增 Browser Tools 的按 Session capability 过滤和 Passthrough 隔离。

## Impact

- 影响 `packages/nexum-protocol`、`packages/nexum-core`、`packages/nexum-application` 和 `packages/nexum-integrations` 的 Browser 公开类型、Ports、Tools、Adapters 和测试。
- 不新增 Browser HTTP route；若后续增加公开 HttpApi，必须单独运行 Client codegen 并更新 API 文档。
- Integration 可能依赖 Provider 官方 SDK/transport，但这些依赖不能进入 Core 或 Protocol。
- 凭据继续由现有 Credential/OAuth 边界管理；Adapter 配置只保存 `credentialRef`，不保存明文 secret。
