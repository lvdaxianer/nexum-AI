# 事件与 SSE 能力

[English](events.md) · 简体中文 · [日本語](events.ja-JP.md) · [한국어](events.ko-KR.md) · [Español](events.es.md) · [Português (Brasil)](events.pt-BR.md) · [繁體中文](events.zh-TW.md)

状态：现状基线

权威来源：`packages/nexum-protocol/src/index.ts`、`packages/nexum-core/src/index.ts`、`packages/nexum-persistence/src/events.ts`、`packages/nexum-server/src/index.ts`

最后核对：2026-12-02

## 1. 事件信封

Runtime 事件以 Session 为范围，由 Core 发布到 `EventSink`，Persistence 提供 `NexumEventHub`，Server 再编码为 SSE。协议事件的公共信封如下：

```json
{
  "eventID": "evt_或 UUID",
  "runID": "run_或 UUID",
  "type": "assistant.text",
  "sessionID": "session-id",
  "sequence": 12,
  "occurredAt": "2026-11-24T00:00:00.000Z",
  "data": { "content": "增量文本" }
}
```

字段规则：

| 字段         | 规则                                                     |
| ------------ | -------------------------------------------------------- |
| `eventID`    | 事件唯一标识；SSE `id` 使用它                            |
| `runID`      | 关联一次运行；恢复或兼容事件缺省时 Server 使用 `unknown` |
| `type`       | 必须使用 Protocol 的事件类型；未知扩展仍需保持字符串兼容 |
| `sessionID`  | 事件所属 Session，客户端不得跨 Session 合并              |
| `sequence`   | Session 内递增游标；重启后从持久化的最后序号继续         |
| `occurredAt` | 事件发生时间；Server 对缺省兼容事件补当前时间            |
| `data`       | 按事件类型解释的结构化数据                               |

事件 sequence 是 Session 游标，不是全局游标。客户端应以 `(sessionID, sequence)` 作为顺序语义，并以 `eventID` 做重复投递去重。

## 2. 当前事件类型

`packages/nexum-protocol/src/index.ts` 当前公开以下事件类型：

| 类别           | 事件                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| Assistant 输出 | `assistant.thinking`、`assistant.reasoning`、`assistant.text`                                                       |
| 工具           | `tool.request`、`tool.result`                                                                                       |
| 交互           | `permission.requested`、`question.request`、`question.result`、`question.cancelled`                                 |
| Context        | `context.compaction.started`、`context.compaction.completed`、`context.compaction.failed`、`context.project.loaded` |
| Skill          | `skill.updated`、`skill.activated`、`skill.failed`                                                                  |
| Model          | `model.attempt`、`model.retry`                                                                                      |
| Session        | `session.name.updated`、`session.model.changed`                                                                      |
| Runtime        | `coding-loop.limit.reached`                                                                                         |
| 终态           | `session.completed`、`session.failed`、`session.cancelled`、`run.settled`                                           |

有明确 Protocol 数据类型的事件包括：`model.attempt`（`attempt`、`maxRetries`）、`model.retry`（增加 `delayMs`、`errorCode`、`willRetry`）、`skill.updated`（`change`、`skillID`、可选 `status`）、`run.settled`（`result`）和 `session.name.updated`（`name`、`updatedAt`）。其他事件的 `data` 是 JSON 对象，由对应能力文档或具体实现解释；客户端不得把未知字段强行转成文本。

`session.name.updated` 只在首条用户 Prompt 被接受后、当前名称仍为默认名称时异步发布。后端生成失败不会影响 Prompt；手工名称和后续 Prompt 不会被覆盖。ChatSurface 将该事件作为宿主列表同步通知，不会把它渲染成聊天消息。

## 3. SSE 连接

端点：

```text
GET /api/nexum/session/{sessionID}/events
```

响应使用 `text/event-stream; charset=utf-8`、`cache-control: no-store` 和长连接。连接建立后先发送注释帧，并持续发送 heartbeat keep-alive：

```text
: nexum-events-connected

```

每个事件编码为：

```text
event: assistant.text
id: event-id
data: {"eventID":"event-id","runID":"run-id","type":"assistant.text","sessionID":"session-id","sequence":12,"occurredAt":"...","data":{"content":"增量文本"}}

```

客户端可以通过以下任一游标恢复：

- `Last-Event-ID: <eventID>`：HTTP 标准 SSE 重连 Header。
- `?after=<eventID>`：兼容查询参数。
- `?afterSequence=<非负整数>`：按 Session sequence 恢复。

同时提供 event ID 和 sequence 时，Server 使用二者中更靠后的游标，避免重连时重复回放。历史窗口默认保留每个 Session 最近 `256` 条事件；游标早于窗口时返回 `410 NEXUM_EVENT_CURSOR_EXPIRED`，客户端应通过 state/history 重建后再订阅。

Client 首次连接也可以使用 `afterEventID`，它会发送为 `Last-Event-ID`，Server 只回放该事件之后的事实。`transport.connected`、heartbeat 和 `transport.disconnected` 属于传输控制帧，不是业务事实，sequence 为 `0`，客户端不得用它推进业务游标或触发 gap 恢复。

当 cursor 过期时，Server 返回的 `data.cursor` 描述保留窗口，`data.snapshot.state` 和 `data.snapshot.messages` 提供 authoritative snapshot 链接。客户端应基于 snapshot 重建投影后重新连接，不要重新提交 Prompt，也不要把 Session 改成 failed、cancelled 或 completed。

## 4. 回放、持久化与淘汰

Event Hub 默认只保存在进程内；配置 `filePath` 后按 JSON 文件持久化，并使用临时文件加 rename 写入。每个 Session 最多保留最近 `256` 条事件；最旧事件淘汰后，过早的 event ID 可能无法命中，只能退化为 sequence 过滤。

文件首次加载通过 `ready()` 等待。文件不存在表示空历史；格式损坏或写入失败抛出 `NexumEventStoreError`，不会把内部文件路径暴露给 HTTP 调用方。

订阅者有 `512` 个 event ID 的去重窗口。事件回放和实时推送都进入同一订阅队列，客户端仍必须做自己的去重，因为断线、代理重试和多次 state 恢复都可能让同一事实被再次观察。

## 5. 终态与客户端投影

一次运行结束时，Core 发布对应的 `session.completed`、`session.failed` 或 `session.cancelled`，随后发布一次 `run.settled`，其 `data.result` 为 `completed`、`failed` 或 `cancelled`。发布终态事件失败时，Core 仍保留运行清理与 Session 状态处理的错误语义，UI 不应仅依赖某一帧 SSE 判定成功。

推荐投影策略：

1. 以 `eventID` 去重，丢弃已经应用的事件。
2. 对同一 Session 只接受比当前游标更大的 `sequence`；发现空洞时暂停增量消费并执行 state/history 恢复，Client 的 `events()` 通过 `onGap` 暴露该边界。
3. `assistant.text`、`assistant.reasoning` 追加到当前 assistant 卡片；`tool.request` 与 `tool.result` 按 `toolCallID` 关联。
4. `permission.requested` 与 `question.request` 创建 pending 卡片，result/cancelled 关闭对应卡片。
5. `model.retry` 只更新重试提示，不把一次重试误显示为新的用户消息。
6. 终态事件更新 Session 展示状态；`run.settled` 作为运行结算事实，用于解除 busy/重试锁。

## 6. 断线恢复流程

```text
记录最后 eventID/sequence
  → SSE 断开
  → GET /session/{id}/state
  → GET messages（必要时按 snapshot 分页）
  → SSE Last-Event-ID + afterSequence 重连
  → 去重并补齐事件
  → 以 terminal/run.settled 解锁 UI
```

如果 state 的 `lastSequence` 大于本地游标，说明本地可能漏事件；优先从该序号重新订阅。若事件已被历史窗口淘汰，则以 canonical history 和当前 state 重建可见投影，不能把“缺少某个中间事件”当作服务器失败。

## 7. 相关入口

- [Session 会话能力](session.zh-CN.md)
- [UI 交互协议](../ui/interaction-protocol.zh-CN.md)
- [UI 状态与恢复](../ui/states.zh-CN.md)
- [Runtime 运行流程](../architecture/runtime-flow.zh-CN.md)
- [Nexum HTTP API](../../apis/nexum.zh-CN.md)
- [Protocol 事件定义](../../packages/nexum-protocol/src/index.ts)
- [Server SSE 测试](../../packages/nexum-server/test/server.test.ts)
