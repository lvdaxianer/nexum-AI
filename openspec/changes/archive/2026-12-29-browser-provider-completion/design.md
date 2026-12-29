# Design

## Context

当前 Core 已有 `NexumBrowserBackend`、Controller、Permission、ArtifactStore 和 Adapter Registry；Application 已有 Browser Tool Runtime；Integration 已有 Playwright MCP Adapter、CDP Remote Backend 和 MCP Transport。新变更在这些边界上补齐诊断、请求、登录态和 Provider Adapter，不重新创建 Session ownership 或 MCP lifecycle。

## Goals / Non-Goals

**Goals:**

- 用同一套 Protocol/Core/Application Contract 支持 Console、Network、受控 request、credentialRef login 和 profile isolation。
- 把 Chrome DevTools、browser-use MCP、Browserbase 接入同一个用户选择的 Adapter Registry。
- 让未知 MCP 保持显式 Passthrough，Normalized Mode 只使用经过验证的 mapping。
- 通过 bounded output、Permission、Artifact reference 和 credential boundary 避免敏感数据泄漏。

**Non-Goals:**

- 不让模型直接读取密码、Cookie、Storage、Authorization header 或完整 response body。
- 不通过 LLM 或工具名相似度自动生成未知 MCP 的 Browser mapping。
- 不在本阶段增加新的 Browser HTTP route，也不让 Provider 依赖进入 Core/Protocol。
- 不在 Adapter 之间自动迁移登录态或自动 fallback。

## Decisions

### 1. 复用现有 Browser Controller 作为唯一安全入口

新增 Backend 可选能力，但所有调用仍从 Controller 进入，沿用 owner Session、Workspace、Permission、timeout、stale observation 和 EventSink。这样 Provider 只负责协议映射，不复制安全规则。

备选方案是让每个 Adapter 自己实现 request/login/diagnostics。放弃原因是会产生不同的脱敏、ownership 和错误语义。

### 2. 使用 credentialRef，不把 secret 放进 Browser Contract

`browser_login` 只携带 credentialRef；Integration 在调用 MCP、CDP 或 Browserbase Transport 前通过现有凭据边界解析实际 secret。Cookie/Storage 只作为宿主控制的 profile state，不进入默认模型目录。

备选方案是让模型提交 password/token。放弃原因是会把凭据暴露到 prompt、ToolResult、事件和日志链路。

### 3. Unknown MCP 只走 Passthrough

Normalized Adapter 必须声明固定 tool mapping 和 capability；tools/list 中未知或参数不兼容的工具不参与自动转换。用户可以通过现有 MCP Passthrough 使用原始工具，保留 `mcp__<server>__<tool>` identity。

备选方案是按名称或 schema 自动推断。放弃原因是无法保证 click/fill/request/login 的语义、安全和参数副作用。

### 4. Provider Adapter 保持独立

Chrome DevTools Adapter 复用现有 CDP Remote Backend；browser-use Adapter 复用 `McpPort`；Browserbase Adapter 使用可替换 `BrowserbaseTransport`。三个 Adapter 不共享供应商 SDK 类型，不在一个文件中维护条件分支。

### 5. 诊断和响应体使用 bounded Artifact

Console/Network 只返回有界摘要；request response body 经过大小限制后保存为 Artifact reference。事件和普通 ToolResult 只携带 safe summary、digest、byteLength 和 contentRef。

## Risks / Trade-offs

- [Risk] Provider 工具名或参数随上游版本变化 → [Mitigation] tools/list capability discovery、显式 mapping、缺失能力过滤和 Fake transport conformance tests。
- [Risk] Network/Console 内容包含 token 或个人数据 → [Mitigation] 默认不返回 body/header，字段脱敏、大小限制、Artifact reference 和安全扫描。
- [Risk] 远程 Provider 关闭不完整 → [Mitigation] Runtime close、Session delete、owner cleanup 都调用 Adapter/Transport close，并测试幂等性。
- [Risk] Browserbase 或 CDP 连接失败影响 Agent → [Mitigation] 返回稳定 upstream error，禁止静默 fallback，Passthrough/其他 Adapter 由用户显式选择。
- [Risk] 新增工具改变现有模型目录 → [Mitigation] Browser 默认 opt-in，按 Adapter capability 过滤，未配置时保持零 Browser side effect。

## Migration Plan

1. 先扩展 Protocol/Core/Application Contract，现有 Playwright MCP 和本地 Backend 继续兼容。
2. 依次注册 CDP、browser-use、Browserbase Adapter，默认不改变未配置 Browser 的 Runtime。
3. 运行跨 Provider conformance tests 和 Application 全量测试，修复两个既有失败。
4. 更新文档并归档 OpenSpec；如需回滚，移除 Provider 注册和新增配置即可保留既有 Playwright/Passthrough 路径。
