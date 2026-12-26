# Proposal

## Why

浏览器刷新后，仍在服务端等待的 Permission/Question 可能从 ChatSurface 消失，但历史事件又会把页面留在“等待中”，用户既看不到可操作请求，也无法判断是否可以继续。现有服务端已经持久化交互快照，但前端刷新恢复没有消费该快照，并且异步状态刷新没有防止旧响应覆盖新状态。

## What Changes

- 让 ChatSurface 在初始化和交互刷新时消费 Session interactions 快照，恢复仍处于 `pending` 的 Permission/Question。
- 以待处理交互列表作为等待态的权威来源，避免历史事件将已结束或不存在的请求永久留在“等待中”。
- 为交互状态刷新增加请求序号，忽略过期响应，避免旧的空列表覆盖新到达的 pending 请求。
- 保持 `recovery_required` 交互不可直接审批，并在回复失败时保留请求上下文和可恢复提示。
- 增加刷新恢复、过期响应、历史事件回放和交互回复失败的回归测试，并补充不含敏感资源内容的安全诊断日志。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `chat-surface`: 刷新、重连和事件回放后必须恢复可操作的 pending Permission/Question，并保持等待态与权威交互列表一致。
- `session-transport-recovery`: 交互快照恢复必须保留稳定 request identity，区分仍可回复的 pending 交互与需要恢复的交互记录。

## Impact

- 影响 `packages/nexum-chat-surface` 的初始化、事件回放和交互状态管理。
- 影响 `packages/nexum-surface-adapter` 的 ChatProtocolAdapter 能力，使其可读取已有的 interactions API。
- 复用现有 Server `/api/experimental/nexum/session/:sessionID/interactions` 接口，不新增外部路由。
- 影响前端交互测试和少量安全诊断日志；不改变服务重启后 `recovery_required` 的既有恢复语义。
