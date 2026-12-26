# Design

## 结论

Server 是附件限制的权威配置来源。`NexumServerOptions` 接受可选的 `attachmentMaxFileBytes` 和 `attachmentMaxBatchBytes`，缺省时使用 100 MiB 与 256 MiB。Server 启动时将配置归一化为正整数，并通过只读的实验性 `GET /api/experimental/nexum/attachment-limits` 返回。

响应同时包含 `maxFileBytes`、`maxBatchBytes`、`maxAttachments` 和 `maxInlineImageBytes`。前两个是用户要求的统一配置；`maxInlineImageBytes` 保留图片走 inline Prompt 时的 20 MiB 请求/模型安全边界，实际图片上限为 `min(maxFileBytes, maxInlineImageBytes)`。资源上传使用 `maxFileBytes`，Prompt 与资源引用合并校验使用 `maxBatchBytes`。

## 数据流

1. Server 启动时一次性计算有效附件限制，并让 Prompt 路由、资源 Store 和配置接口复用同一对象。
2. 默认 ChatProtocolAdapter 请求附件限制接口；ChatSurface 在初始化和限制变化时保存当前限制。
3. 文件选择、剪贴板粘贴和解析前校验读取当前限制；配置接口失败时使用与 Server 相同的默认值，并保留原有可操作错误提示。
4. Server 对所有客户端输入再次校验，客户端配置不构成信任边界。

## 兼容性

- 新增 adapter 能力为可选，旧宿主继续使用默认值。
- 新增 HTTP route 位于 experimental 命名空间，不影响已有 Prompt/资源路由。
- `NexumServerOptions` 未设置新字段时保持当前资源上传默认值和批次默认值；inline 图片继续使用 20 MiB。
- API 错误保留现有稳定 `errorCode`、中文 message 和 `traceId` 结构。

## 失败与可观测性

- 限制配置为非正整数时启动失败，避免产生无效校验边界。
- 配置读取失败不清空用户已选择的附件；前端回退默认值并显示已有可重试提示。
- 复用统一 HTTP request logger，日志只包含 requestId、traceId、路由、耗时和状态，不记录文件内容或 Base64。

## 验证

- 先为 Server 配置归一化、limits endpoint、adapter mapping 和 ChatSurface 动态校验写失败测试。
- 运行受影响 package focused tests、Server API tests、根目录 `bun run generate`（Public Server HttpApi 变更后）和 `bun run check`。
- 用 `git diff --check`、OpenSpec strict validation 和代码审查确认默认值、错误提示和前后端边界一致。
