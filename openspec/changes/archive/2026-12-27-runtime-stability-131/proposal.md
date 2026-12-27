# Proposal

## Why

`nexum-ai@1.3.0` 在浏览器等待、模型思考心跳、ChatSurface 状态收口和网关错误处理上存在跨层竞态与不稳定错误。长时间模型调用可能触发 Playwright 的负 timeout 警告，终态之后可能继续发送 thinking 事件并让页面恢复为 running，HTML 网关错误页也会被错误地当作 JSON 解析。

## What Changes

- 将发布包使用的 Playwright 依赖升级到已修复版本，并确认依赖树不再包含 1.60.0。
- 让 thinking heartbeat 的停止操作清理 interval、阻止新发布、等待 in-flight publish，并吞掉发布失败的异步 rejection。
- 保证 heartbeat 停止完成后才发布运行终态，避免终态事件之后出现会改变状态的 thinking 事件。
- 让 ChatSurface 在 completed、failed、cancelled 后拒绝非终态活动事件重新设置 running，并正确识别 run-level terminal 事件。
- 让 JSON 请求和 SSE 请求统一先读取文本、按 Content-Type 安全解析，并将非 2xx 响应映射为稳定的 `NexumClientError`。
- 增加 deadline、heartbeat、终态状态机和 HTML/JSON HTTP 错误回归测试。

## Capabilities

### New Capabilities

- `client-response-safety`: 为 Nexum 客户端提供对 JSON、HTML 和畸形错误响应的一致、安全解析与稳定错误契约。

### Modified Capabilities

- `browser-runtime`: 浏览器等待达到 deadline 时必须以非负计时器安全地结束，并返回稳定 timeout 结果。
- `nexum-run-lifecycle`: heartbeat 必须在运行终态发布前停止并完成所有已开始的发布，保持终态事件顺序。
- `chat-surface`: Session 进入终态后，后续活动事件不得将 UI 恢复为 running。

## Impact

影响 `packages/nexum-integrations`、`packages/nexum-core`、`packages/nexum-chat-surface`、`packages/nexum-client`、Playwright 版本 catalog、发布构建脚本和 Bun lockfile。不会修改 `node_modules`，也不会新增公共 HTTP 路由或破坏现有 API 形状。
