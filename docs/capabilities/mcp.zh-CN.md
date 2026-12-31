# MCP Server 生命周期

[English](mcp.md) · 简体中文 · [日本語](mcp.ja-JP.md) · [한국어](mcp.ko-KR.md) · [Español](mcp.es.md) · [Português (Brasil)](mcp.pt-BR.md) · [繁體中文](mcp.zh-TW.md)

状态：现状基线（2026-12-29）

权威来源：[`packages/nexum-core/src/mcp.ts`](../../packages/nexum-core/src/mcp.ts)、[`packages/nexum-server/src/index.ts`](../../packages/nexum-server/src/index.ts)、[`packages/nexum-integrations/src/oauth.ts`](../../packages/nexum-integrations/src/oauth.ts)

## 统一注册模型

MCP 注册有两个正交维度：

- **Transport**：HTTP 是远程 MCP；stdio 是 Runtime 在本机启动和托管的本地 MCP 子进程。两者都进入同一个 Runtime Registry，使用同一套状态、重试、目录发现、权限和清理流程。
- **Scope**：Global 对所有 Session 可见并持久化到 Runtime 配置；Session 只对指定 Session 可见，随 Session 关闭清理，不写入 Global 配置。相同 `id` 在不同 Scope 下可以并存，真正的身份是 `scope + serverID`。

CLI、Client 和 Web 都是 Runtime 的适配器：CLI 负责命令行注册和诊断，Client 负责 HTTP API 请求，Web 负责状态呈现；它们不各自维护 MCP 连接。Runtime 是唯一的 transport 所有者和连接状态来源。左侧的 MCP Server 统计只计算注册的 Server，不把 MCP Tool 或本地 Function Calling Tool 混入；工具目录会在 Application 层按当前 Session 合并。

这里的“注册 Tool”需要区分两种情况：MCP Server 通过 `tools/list` 暴露的 Tool 属于 MCP；应用内直接声明的 Function Calling 函数属于本地 Tool，不是 MCP。两者都可以被模型看到并调用，但只有 MCP Tool 经过 MCP 的 `tools/call` 和 Server/Transport 生命周期。

## 生命周期

MCP 支持远程 HTTP 和本地 stdio 两种 transport。配置先写入 Runtime 配置存储，再由 Local Runtime 在启动恢复阶段装配 Registry、异步发起连接。Server 启动只等待配置恢复，不等待连接成功；因此 Client 可以立即读取到 `pending` 状态，并由 Runtime 继续完成连接。

连接所有权在 Runtime/Server，Client 页面只读取状态快照并发起显式控制操作，不创建 transport、不保存 OAuth token，也不实现自己的重试状态机。状态流转为：

`disabled → pending → retrying → connected`

连接失败进入有限重试：延迟依次为 `250ms → 1s → 3s`，最多调度 3 次。达到上限进入 `failed`；官方 SDK 判断需要用户授权时进入 `needs_auth`，授权完成后由调用方再次连接。`invalid_config`、`needs_auth`、主动 disconnect/close 不会自动重试。断开、移除和 `runtime.close()` 都会取消当前连接操作、清理 timer 并释放 transport，重复关闭安全。

`GET /mcp` 的安全快照可包含 `retryAttempt` 和 `nextRetryAt`，但不会返回 Authorization、Cookie、token、secret、API key 或 OAuth 凭据。Client 页面启动时读取一次列表；只要存在 `pending/retrying`，就在页面可见时每秒轮询，页面隐藏或卸载时清理轮询。

注册请求示例：

```json
{
  "id": "remote-search",
  "name": "Remote Search",
  "url": "https://example.com/mcp"
}
```

本地 stdio MCP 使用 `command`、`args`，可选 `cwd` 和 `env`，不使用 URL 或 OAuth：

```json
{
  "id": "github-tools",
  "name": "GitHub Tools",
  "transport": "stdio",
  "command": "node",
  "args": ["./mcp/github-server.mjs"],
  "cwd": "/workspace/project",
  "env": { "GITHUB_HOST": "github.com" }
}
```

Runtime 会为该配置启动独立子进程，并把 stdin/stdout 交给 MCP SDK。`env` 中
不能放 token 等凭据值，凭据形状的环境变量会在持久化前被拒绝。HTTP 和
stdio 配置都可以通过 `createLocalRuntime({ mcpServers })` 注入。配置按 `id`
持久化：相同 ID、相同规范化配置重复启动是幂等操作；相同 ID 但配置不同会报
冲突，不会静默覆盖已持久化内容。

配置边界会规范化 URL，并拒绝把 `Authorization`、Cookie、token、secret 或 API key 放进公开配置。OAuth token、refresh token、client secret 只能进入 `McpCredentialStore`，不会出现在 Server 列表、目录、事件、工具结果或普通日志中。

## 实验性 HTTP API

公共前缀为 `/api/experimental/nexum`：

| 方法     | 路径                              | 作用                              |
| -------- | --------------------------------- | --------------------------------- |
| `GET`    | `/mcp`                            | 列出当前 MCP Server 状态          |
| `POST`   | `/mcp`                            | 注册 HTTP 或 stdio Server         |
| `POST`   | `/mcp/{id}/connect`               | 发起连接                          |
| `POST`   | `/mcp/{id}/disconnect`            | 断开连接                          |
| `DELETE` | `/mcp/{id}`                       | 移除注册                          |
| `GET`    | `/mcp/{id}/tools`                 | 读取工具目录                      |
| `GET`    | `/mcp/{id}/resources`             | 读取资源目录                      |
| `GET`    | `/mcp/{id}/prompts`               | 读取 Prompt 目录                  |
| `POST`   | `/mcp/{id}/oauth/authorize`       | 创建 OAuth 授权尝试               |
| `GET`    | `/mcp/oauth/{attemptID}`          | 查询授权状态                      |
| `POST`   | `/mcp/oauth/{attemptID}/complete` | 提交 loopback/粘贴的 redirect URL |
| `POST`   | `/mcp/oauth/{attemptID}/cancel`   | 取消授权尝试                      |

OAuth 优先启动 `127.0.0.1` loopback callback；无浏览器回调能力时，将完整 redirect URL 提交到 `complete` 即可。授权尝试有唯一 ID、过期时间、取消和最终状态，`state` 与 PKCE verifier 绑定在这次尝试中。

授权完成后由 Runtime OAuth manager 写入 `McpCredentialStore`，再触发目标 MCP 重新连接；授权流程不进入自动重试计数。Client 只打开授权 URL，并通过状态列表观察连接是否恢复。

## 工具桥接

连接后的 MCP 工具会注册到 Application Tool Registry，名称为 `mcp__{server_namespace}__{tool_name}`，并保留 MCP `inputSchema`。执行前经过统一 Permission，调用携带 Session ID 与取消信号；目录变化通过事件触发去抖刷新。

## Browser 标准化与 Passthrough

Browser MCP 有两条明确路径：

- `normalized`：Application 只把已注册 Adapter 的显式 mapping 暴露成统一 Browser Contract。当前新增的 `chrome-devtools`、`browser-use-mcp` 和 `browserbase` 都是独立 Adapter，分别复用 CDP Transport、browser-use MCP 或 BrowserbaseTransport。
- `passthrough`：当 MCP 工具没有标准化 Adapter，或者用户需要供应商专用能力时，按 `serverID` 和 `scope` 透传原始 `mcp__{server_namespace}__{tool_name}` 工具。

`tools/list` 中未知的 MCP Tool 不会按名称相似度自动转换成 Browser Tool；它必须显式增加 Adapter mapping，或者由用户选择 Passthrough。Normalized Adapter 失败时也不会自动 fallback 到另一个 Adapter 或本地浏览器。

Browser Adapter 配置只接受 `credentialRef`，不接受 API Key、密码、Cookie、Storage 或
Authorization header。真实凭据仍由宿主 Credential/OAuth/Transport 边界解析；Browser
请求与登录还要经过 Browser Permission、URL/method/body/timeout 校验和响应脱敏。

两条路径共享同一个 MCP Registry：Passthrough 直接把 Registry 中已注册 Server 的原始
Tool 暴露给模型；MCP-backed Normalized Adapter 通过同一个 `McpPort` 做显式 mapping，
只把符合 Browser Contract 的能力暴露为 `browser_*`。Adapter 不拥有 Server 注册和
OAuth 生命周期，也不创建第二套 Registry。

## Browser 工具与单一 MCP Registry

Browser Adapter 与 MCP Passthrough 共用 Application 注入的同一个 MCP Registry，不会另建连接注册表。在 Browser `normalized` 模式下，所选 Adapter Server 的原始 MCP 工具会从模型目录中隐藏，只暴露按能力裁剪的 `browser_*`（含满足能力条件时的 `browser_inspect_batch`） 工具。

在 `passthrough`（`browser.passthrough: { serverID, scope? }`）下，符合 `serverID`、`scope` 与 Session 可见性的原始 `mcp__...` 工具继续暴露。调用按 `mcp.call` 与 `mcp://<server>/<tool>` 进入权限策略并保持 Session binding 隔离，不改变 MCP 注册、OAuth、凭据、重连或 Tool Changed 刷新机制。详见 [Browser Runtime](browser.zh-CN.md)。
