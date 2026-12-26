# Proposal

## Why

当前 ChatSurface、Prompt Server 校验和附件资源 Store 分别维护附件大小常量，导致前端提示与后端拒绝条件可能不一致。需要让 Server 配置成为唯一来源，同时保留默认值，使旧宿主无需配置也能继续工作。

## What Changes

- 在 `NexumServerOptions` 增加附件单文件和单次总量配置，默认分别为 100 MiB 和 256 MiB。
- 增加只读的公开附件限制能力接口，返回有效配置和图片 inline 的独立安全上限。
- 让 Prompt、资源引用、资源 Store 和 ChatSurface 使用同一份有效配置；服务端仍是最终校验边界。
- 让默认 ChatSurface adapter 读取限制，前端选择、粘贴、解析和提示使用服务端返回值；旧 adapter 无此能力时回退到相同默认值。
- 更新 API 文档、Protocol/Client 生成代码和回归测试，确保配置边界、默认值、错误提示与失败保留行为一致。

## Capabilities

### New Capabilities

- `attachment-limits`: 统一公开附件限制配置、默认值和客户端消费契约。

### Modified Capabilities

- `attachment-context`: 前端附件校验使用服务端下发的有效单文件/批次限制。
- `multimodal-prompt`: Prompt 附件校验使用统一批次限制，并保留图片 inline 安全边界。
- `attachment-resource`: 资源上传单文件和引用批次校验使用统一配置。

## Impact

- 影响 `packages/nexum-server` 的 Server options、路由和附件校验。
- 影响 `packages/nexum-client`、`packages/nexum-surface-adapter` 和 `packages/nexum-chat-surface` 的公开能力与前端校验。
- 影响 `apis/nexum.md`、OpenSpec specs 和生成 Client 文件；不新增依赖，不改变旧配置的默认行为。
