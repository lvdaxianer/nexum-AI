# 事件、SSE 与任务进度

[English](events.md) · 简体中文 · [日本語](events.ja-JP.md) · [한국어](events.ko-KR.md) · [Español](events.es.md) · [Português (Brasil)](events.pt-BR.md) · [繁體中文](events.zh-TW.md)

状态：现状基线（本文是中文事件与任务进度的汇总入口）

权威来源：`packages/nexum-protocol/src/index.ts`、`packages/nexum-core/src/index.ts`、`packages/nexum-core/src/subagent-coordinator.ts`、`packages/nexum-application/src/orchestration-executor.ts`、`packages/nexum-persistence/src/events.ts`、`packages/nexum-server/src/index.ts`、`packages/nexum-client/src/index.ts`

最后核对：2026-12-26

本文把原来分散在 README、Session、Plugin 文档里的事件内容汇总到一处，回答四个问题：

1. **怎么订阅事件**：Session SSE 或 Client `session.events()`（第 2、3 节）。
2. **有哪些事件、字段是什么**：完整事件目录与进度关键字段（第 4、5 节）。
3. **怎么断线恢复**：`state.lastSequence`、`Last-Event-ID`、`onGap`、`replayEvents` 与 `410` 处理（第 8 节）。
4. **怎么判断任务完成了多少、怎么组合 Goal / Orchestration / task 快照**：Journal、快照组合与可直接运行的进度面板示例（第 6、7、9 节）。

## 1. 先分清四条数据通道

很多"事件名对不上、订阅了收不到"的问题，来自把不同通道的事实混在一起。Nexum 里与任务状态相关的数据分属四条通道：

| 通道 | 内容 | 获取方式 | 适合场景 |
| --- | --- | --- | --- |
| **Session SSE 实时事件** | 模型输出、工具调用、Run/Session 生命周期、`subagent.*`、`prompt.*` 等运行事实 | `GET /api/nexum/session/{sessionID}/events`；`client.experimental.nexum.session.events(...)` | 实时 UI、流式输出、任务进度面板的事件驱动刷新 |
| **Execution Journal**（执行日志） | `execution.*` 与 `orchestration.*`（如 `orchestration.plan.accepted`、`orchestration.worker_done`）append-only 持久化事实 | `GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal`；`client.experimental.nexum.session.journal(...)` | 审计、重启后重建单次执行细节、编排任务时间线 |
| **快照接口** | `state`（含 `task`、`orchestrations`、`goals`、`lastSequence`）、`goals`、`subagents`、`recovery`、messages | 对应 GET 接口或 Client 同名方法 | 首次进入页面、断线重建、获取聚合进度数字与子任务列表 |
| **Plugin Hook**（`nexum.plugin-hook.v1`） | Server 进程内插件回调 `handle(event)`，订阅 `run.usage`、`run.settled` 等 Runtime 事件 | 在 Plugin Manifest 中声明 `kind: "hook"`，在 `mount` 中返回 Hook | 后端计量、计费、审计、向外部系统转发；**不是浏览器 SSE 的替代品** |

最容易混淆的两点：

- **`orchestration.plan.accepted`、`orchestration.delegation.started`、`orchestration.delegation.completed`、`orchestration.worker_done`、`orchestration.plan.completed` 等是 Execution Journal 条目类型，不是 Session SSE 事件类型。** 它们不会以同名 `type` 出现在 `/session/{id}/events` 流里。SSE 上对应子任务实时动态的是 `subagent.*` 事件，聚合进度在 `state.orchestrations`，完整编排时间线在 Journal。详见第 6 节。
- **`session.recovery.pending` 是真实的 SSE 事件，但当前未列入 `NEXUM_EVENT_TYPES` 枚举。** 它表示本轮 Run 结算时任务尚未真正完成（在等 Goal 验证或编排子任务）。客户端必须按字符串兼容处理枚举外的事件类型（见第 4.3、5.5 节）。

## 2. 快速订阅

### 2.1 使用 Client SDK

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const sessionID = "<SESSION_ID>"

// HTTP 快照方法返回 { data, meta } Envelope，快照本体在 .data 上
const stateRes = await client.experimental.nexum.session.state({ sessionID })
let lastSequence = stateRes.data.lastSequence

for await (const event of client.experimental.nexum.session.events(
  { sessionID },
  {
    afterSequence: lastSequence,
    onGap: async () => {
      const latest = (await client.experimental.nexum.session.state({ sessionID })).data
      // 在这里用 latest 重建面板快照；返回快照覆盖的最高 sequence，Client 会从其后继续订阅
      return latest.lastSequence
    },
  },
)) {
  // events() yield 的是裸 NexumEvent，不再包 { data, meta } 外层
  console.log(event.sequence, event.type, event.data)
  lastSequence = event.sequence
}
```

Client 命名空间与返回值约定：

- 当前 Session 管理方法（`create`、`state`、`events`、`goals`、`journal`、`replayEvents` 等）位于 `client.experimental.nexum.session` 下，对应 HTTP 路由大多已在 `/api/nexum` 下稳定；`subagent`、`workItem` 则与 `session` 同级位于 `client.experimental.nexum` 下。`client.session` 只承载 `prompt`、`steer`、`cancelPrompt`、`prompts`、`messages`、`continue`、`fork`、`model`、`models` 等少量方法。
- `create`、`state`、`goals`、`journal` 等普通 HTTP 方法返回 `{ data, meta }` Envelope，读取业务数据用 `res.data`（例如 `stateRes.data.lastSequence`、`goalsRes.data`）。`session.events()` 是 SSE 迭代器，直接 yield `NexumEvent`。
- 类型可从 `nexum-ai/protocol` 导入（如 `NexumEvent`、`NexumSessionState`、`NexumOrchestrationState`、`NexumGoal`）。

### 2.2 直接使用 HTTP SSE

```bash
curl -N --no-buffer \
  -H 'Accept: text/event-stream' \
  "http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/events?afterSequence=0"
```

带游标重连：

```bash
curl -N --no-buffer \
  -H 'Accept: text/event-stream' \
  -H 'Last-Event-ID: <EVENT_ID>' \
  "http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/events?afterSequence=42"
```

### 2.3 相关 HTTP 端点速查

| 用途 | Method 与路径 | Client 方法（均位于 `client.experimental.nexum` 下，除注明外） |
| --- | --- | --- |
| Session SSE 订阅 | `GET /api/nexum/session/{sessionID}/events` | `session.events({ sessionID }, options)` |
| 有限事件回放（JSON，非 SSE） | `GET /api/experimental/nexum/session/{sessionID}/events` | `session.replayEvents({ sessionID, afterSequence?, limit? })` |
| Session 状态快照 | `GET /api/nexum/session/{sessionID}/state` | `session.state({ sessionID })` |
| 执行恢复摘要 | `GET /api/nexum/session/{sessionID}/recovery` | `session.recovery({ sessionID })` |
| 分页对话历史 | `GET /api/experimental/nexum/session/{sessionID}/messages`（稳定方法在 `client.session.messages`） | `session.messages({ sessionID, before?, limit?, snapshotID? })` |
| Execution Journal | `GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal` | `session.journal({ sessionID, executionID })` |
| Goal 列表 / 详情 | `GET /api/experimental/nexum/session/{sessionID}/goals[/{goalID}]` | `session.goals(...)` / `session.goal(...)` |
| 创建 / 更新 Goal 进度 | `POST /api/experimental/nexum/session/{sessionID}/goals`、`PATCH .../goals/{goalID}` | `session.createGoal(...)` / `session.updateGoal(...)` |
| Goal 生命周期操作 | `POST .../goals/{goalID}/(pause\|resume\|replace\|verify\|cancel)` | `session.pauseGoal` / `resumeGoal` / `replaceGoal` / `verifyGoal` / `cancelGoal` |
| 开关 Session Goal Mode | `PUT /api/nexum/session/{sessionID}/goal-mode`，body `{ "enabled": true }` | （暂无封装，直接 HTTP 调用） |
| SubAgent 列表 / 详情 | `GET /api/experimental/nexum/session/{sessionID}/subagents[/{childSessionID}]` | `subagent.list({ parentSessionID })` / `subagent.detail(...)`（`subagent` 与 `session` 同级） |
| Work Item SSE 流 | `GET /api/experimental/nexum/work-items/{workItemID}/events` | `workItem.events({ workItemID }, options)` |
| 能力发现（含 `eventTypes`） | `GET /api/nexum/capabilities` | `client` 的 capabilities 查询或直接 HTTP |

所有 JSON 接口成功响应都是 `{ "data": ..., "meta": { "protocolVersion": ..., "traceId": ... } }`；错误响应含 `errorCode`、`message`、`traceId`，部分带 `data`。

## 3. SSE 连接、帧格式与游标

### 3.1 响应与帧格式

`GET /api/nexum/session/{sessionID}/events` 仅支持 `GET`。响应头为：

- `Content-Type: text/event-stream; charset=utf-8`
- `Cache-Control: no-store`
- `Connection: keep-alive`

连接建立后，Server 依次发送注释帧和 `transport.connected` 帧：

```text
: nexum-events-connected

event: transport.connected
id: transport:...
data: {"eventID":"transport:...","runID":"transport","type":"transport.connected","sessionID":"...","sequence":0,"occurredAt":"...","data":{"status":"connected","transport":true}}

```

随后进入业务事件与心跳循环：

- 默认每 **15 秒**（`heartbeatMs` 默认 `15_000`）无事件时发送一次 `transport.heartbeat`，`data` 为 `{ "status": "alive", "transport": true }`。
- 所有 `transport.connected`、`transport.heartbeat`、`transport.disconnected` 帧的 `sequence` 都是 **`0`**、`runID` 是 `"transport"`。它们是传输控制帧，不是业务事实：**不得用它们推进业务游标、触发 `onGap` 或修改任务状态**。原生解析 SSE 时必须自行跳过 `sequence === 0`（Client `events()` 已自动跳过）。
- 流正常结束或内部错误时可能发送 `transport.disconnected` 后关闭流。Server **不会因为某个 Run 到达终态就主动关闭 SSE 连接**；同一 Session 后续唤醒的新 Run 会继续在同一条流上推送。

业务事件编码为：

```text
event: assistant.text
id: event_001
data: {"eventID":"event_001","runID":"run_001","type":"assistant.text","sessionID":"session_001","sequence":12,"occurredAt":"2026-11-24T00:00:00.000Z","data":{"content":"增量文本"}}

```

`event:` 字段等于 `type`；`id:` 字段等于 `eventID`（兼容旧事件缺省 `eventID` 时为 `${sessionID}:${sequence}`）。

### 3.2 恢复游标参数与优先级

支持三种游标输入：

| 参数 | 位置 | 说明 |
| --- | --- | --- |
| `afterSequence` | query，非负整数 | 只返回 `sequence` **严格大于**该值的事件；非整数或负数返回 `400 NEXUM_INVALID_REQUEST` |
| `Last-Event-ID` | HTTP Header | 标准 SSE 重连 Header，值为之前的 `eventID` |
| `after` | query | `Last-Event-ID` 的兼容查询参数；同时有 Header 时 Header 优先 |

回放规则（Event Hub `replayHistory`）：

- 只给 `afterSequence`：返回窗口内 `sequence > afterSequence` 的事件。
- 给 `Last-Event-ID` / `after` 且能在保留窗口内找到该事件：以该事件的 `sequence` 为下界；若同时给了 `afterSequence`，取 **`max(eventID对应的sequence, afterSequence)`**，只返回严格更大的事件。
- 给了 `Last-Event-ID` 但该 `eventID` **已不在保留窗口内**（例如 UUID 格式的 `eventID` 已被淘汰，或重启后查不到）：
  - 若同时给了合法的 `afterSequence`，退化为按 `afterSequence` 过滤；
  - 若没给 `afterSequence`，会回放当前窗口内全部保留事件！因此客户端必须始终记录本地 `lastSequence` 并按 `(sessionID, sequence)` 去重，不能假设服务端回放一定没有重复。
- 首次进入页面推荐先拉 `state` 拿 `lastSequence`，再用 `?afterSequence=<lastSequence>` 订阅，跳过历史窗口回放。

### 3.3 事件信封字段

业务事件的公共字段（`NexumEvent` / `RuntimeEvent`）：

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `eventID` | string | 事件唯一标识，SSE `id` 使用它；用于跨次投递去重 |
| `runID` | string | 关联一次运行；Core 中 `runID` 等于本轮 `executionID`；兼容事件缺省时 Server 补 `"unknown"` |
| `type` | string | 事件类型字符串；`NexumEvent<T>` 默认类型参数为 `NexumEventType`，但运行时会出现枚举外扩展类型 |
| `sessionID` | string | 事件所属 Session。注意 `subagent.*` 事件的 `sessionID` 是**父 Session** |
| `sequence` | number | Session 内从 1 开始递增的游标（传输帧固定为 0）；重启后从持久化最后序号继续 |
| `occurredAt` | string（ISO 时间） | 事件发生时间 |
| `requestId` / `traceId` / `workflowId` | string，可选 | 请求、链路与工作流追踪上下文；存在时也会透传到 Hook 和 Journal 上下文 |
| `data` | object，可选 | 按 `type` 解释的结构化负载 |

`sequence` 是 **Session 级**游标，不是全局游标。跨 Session 聚合时必须分别以 `(sessionID, sequence)` 维护游标，不要跨 Session 比较 `sequence` 大小。

### 3.4 持久化、保留窗口与 `410`

- Event Hub 默认在进程内存中保存历史；配置 `filePath` 后写入 JSON 文件（临时文件 + rename 原子替换），首次加载通过 `ready()` 等待，文件格式损坏或写入失败抛 `NexumEventStoreError`。
- 每个 Session 最多保留最近 **`256`** 条业务事件，超出后最旧事件被淘汰；`oldestSequence` 为窗口内最小 `sequence`。
- 每个订阅者内部有 **`512`** 个 `eventID` 的去重记忆，回放与实时推送进入同一队列，客户端仍需按 `eventID` / `sequence` 自行去重。
- 当请求的游标早于保留窗口（`cursor < oldestSequence - 1`）时，SSE 和 JSON 回放接口都会返回：
  - HTTP `410`，`errorCode: "NEXUM_EVENT_CURSOR_EXPIRED"`；
  - `data.cursor`: `{ "oldestSequence": number, "latestSequence": number }`；
  - `data.snapshot`: `{ "state": "/api/nexum/session/.../state", "messages": "/api/experimental/nexum/session/.../messages" }`（指向权威快照 URL）。

收到 `410` 的正确处理：**只通过 state + messages 重建快照，然后从新的 `lastSequence` 重新订阅 SSE**。不要重新提交 Prompt，也不要把 Session 标记成 `failed` / `cancelled` / `completed`。

## 4. 完整事件目录

### 4.1 `NEXUM_EVENT_TYPES` 全量分组

`packages/nexum-protocol/src/index.ts` 中的 `NEXUM_EVENT_TYPES` 是当前公开事件枚举，运行实例也可通过 `GET /api/nexum/capabilities` 返回的 `eventTypes` 查看。按用途分组如下：

| 分组 | 事件类型 |
| --- | --- |
| 传输控制（`sequence = 0`） | `transport.connected`、`transport.heartbeat`、`transport.disconnected` |
| Session 生命周期与元信息 | `session.started`、`session.name.updated`、`session.model.changed`、`session.completed`、`session.failed`、`session.cancelled` |
| Prompt 队列 | `prompt.submitted`、`prompt.queued`、`prompt.steered`、`prompt.cancelled`、`prompt.delivered`、`prompt.completed`、`prompt.failed` |
| Run 生命周期与结算 | `run.started`、`run.completed`、`run.failed`、`run.cancelled`、`run.timeout`、`run.usage`、`run.settled` |
| 运行阶段可观测性 | `run.phase` |
| Assistant 输出 | `assistant.thinking`、`assistant.reasoning`、`assistant.text` |
| 工具调用 | `tool.request`、`tool.result`、`tool.started`、`tool.completed` |
| 权限与反问 | `permission.requested`、`question.request`、`question.result`、`question.cancelled` |
| Context 与项目上下文 | `context.compaction.started`、`context.compaction.completed`、`context.compaction.failed`、`context.project.loaded` |
| Skill | `skill.updated`、`skill.activated`、`skill.failed` |
| Plugin 生命周期与模型流 | `plugin.updated`、`plugin.activated`、`plugin.failed`、`plugin.deactivated`、`plugin.model.started`、`plugin.model.reasoning`、`plugin.model.text`、`plugin.model.reasoning.unavailable`、`plugin.model.completed`、`plugin.model.failed` |
| 模型调用与重试 | `model.attempt`、`model.retry` |
| Coding Loop 限制 | `coding-loop.limit.reached` |
| SubAgent 生命周期与进度 | `subagent.started`、`subagent.completed`、`subagent.failed`、`subagent.cancelled`、`subagent.inactive`、`subagent.result.ready`、`subagent.review.ready`、`subagent.workspace.integration.completed`、`subagent.workspace.integration.conflicted`、`subagent.workspace.cleanup.completed`、`subagent.workspace.cleanup.failed`、`subagent.permission.requested`、`subagent.permission.resolved`、`subagent.heartbeat`、`subagent.progress`、`subagent.fallback.started`、`subagent.close.requested`、`subagent.closed`（共 18 个） |
| Work Item 与 Mission | `work-item.created`、`work-item.status.changed`、`mission.created`、`mission.started`、`mission.completed`、`mission.failed` |
| Workspace | `workspace.requested`、`workspace.provisioning`、`workspace.ready`、`workspace.started`、`workspace.task.completed`、`workspace.review.requested`、`workspace.integration.requested`、`workspace.integration.completed`、`workspace.integration.conflicted`、`workspace.cleanup.requested`、`workspace.cleaned`、`workspace.failed` |

几点说明：

- `session.name.updated` 只在首条用户 Prompt 被接受后、名称仍为默认名称时异步发布；后端生成失败不影响 Prompt，手工名称不被覆盖。ChatSurface 只把它当列表同步通知，不渲染成聊天消息。
- `subagent.*` 在**父 Session 的事件流**上发布（事件 `sessionID` = 父 Session ID，`data.childSessionID` 标识子 Session）。若要查看子 Agent 的 `assistant.text` / `tool.*` 明细，需另外订阅子 Session 自己的 SSE。`subagent` 相关通知类 Hook 也走同一事件源。
- `work-item.*` 通过 `GET /api/experimental/nexum/work-items/{workItemID}/events` 流订阅（Event Hub 键为 `work-item:{workItemID}`）；`mission.*`、`workspace.*` 事件按各自发布时的 `sessionID` 或关联流投递，消费时以事件 `type` 和 `data` 中的关联 ID 为准。
- 通知中心（Notification Center）另有独立的 `notification.created/updated/deleted/read_all` 事件流，协议类型是 `NEXUM_NOTIFICATION_EVENT_TYPES`，不并入 Session 运行时事件枚举。

### 4.2 Protocol 中有明确 `data` 类型的事件

`NexumEventDataByType` 为以下类型提供了精确的 TypeScript 数据类型：

- `prompt.*`（7 个）：`NexumPromptQueueEventData`（`promptID`、`executionID`、`status`、`errorCode?`、`correlation?`）
- `session.name.updated`、`session.model.changed`
- `skill.updated`、`plugin.updated` / `activated` / `failed` / `deactivated`
- `plugin.model.*`（6 个）：`NexumPluginModelEventData`
- `model.attempt`（`attempt`、`maxRetries`）、`model.retry`（增加 `delayMs`、`errorCode?`、`willRetry: true`、`role?`、`model?`）
- `run.started`、`run.usage`、`run.settled`、`run.completed` / `run.failed` / `run.cancelled` / `run.timeout`
- `subagent.*`（除结果/权限等特化类型外多为 `NexumSubagentEventData`，详见第 5 节）
- `work-item.*`、`mission.*`、`workspace.*`

其余事件的 `data` 是 `JsonObject`，按第 5 节和对应能力文档解释。客户端遇到不认识的 `type` 时保留原始 JSON，不要强行转成文本或丢弃整个信封。

### 4.3 枚举外但实际会发出的运行时事件

Core 内部 `publish(type: string, data?)` 接受任意字符串，以下类型当前不在 `NEXUM_EVENT_TYPES` 中，但线上 SSE 流会出现：

| 事件类型 | `data` 字段 | 触发时机与处理建议 |
| --- | --- | --- |
| `session.recovery.pending` | `{ recovery: "goal_supervisor" \| "orchestration_waiting", reason: "verification_incomplete" \| "no_progress" \| "unrecoverable_failure" \| "required_children_active", summary?: string, continuationAvailable?: boolean }` | The Goal Supervisor requires verification/continuation, detected no progress, or orchestration children are still active. Followed by `run.settled` with `result: "recovery_waiting"` for recoverable cases; never treat it as completion |
| `model.first_token.timeout` | `{ attempt: number }` | 首次 token 等待超时；通常伴随后续 `model.retry` 或失败终态 |
| `model.reasoning.timeout` | `{ attempt: number }` | 推理阶段超时；处理同上 |
| `loop-hook.failed` | `{ phase: string }` | Loop Hook 执行失败；Core 吞掉 Hook 错误继续主 Loop，仅作诊断提示 |

此外 `contextualLifecycle` 为 `false`（运行上下文完全没有 `requestId` / `traceId` / `workflowId` / `promptID`）时，Core 不发布 `session.started`、`run.started`、`tool.started` 及部分终态摘要帧。通过正常 Prompt 接口提交的请求都带有 `promptID`，会走完整生命周期事件路径。

### 4.4 可恢复的运行阶段

`run.phase` 是低延迟进度信号：即使模型暂时没有文本输出，客户端也能知道运行正在做什么。其 `data` 为 `{ executionID, phase, step? }`，`phase` 取值为 `preparing`、`compacting`、`waiting_model`、`streaming_reasoning`、`streaming_text`、`waiting_tool`、`running_tool`、`waiting_permission`、`waiting_question`、`retrying` 或 `settling`。该数据仅用于观测，不包含 Prompt、隐藏推理、凭据或未经脱敏的工具输入。

Session 运行时，`GET /api/nexum/session/{sessionID}/state` 还可能返回 `activity: { executionID, phase, updatedAt, step? }`。切换 Session 时应立即显示本地“正在恢复/重新连接”状态；收到 state 后先应用 `state.activity`，再按顺序应用 `run.phase` SSE 事件。空闲或终态 Session 不返回活动中的 `activity`；遇到未知阶段时不要清除最后一个可信状态。

### 4.5 按阶段展示进度

进度 UI 应优先使用 `run.phase`，不要通过 `assistant.text` 是否到达来猜测状态。`waiting_model` 表示等待首个模型增量，`waiting_tool` / `running_tool` 表示工具边界，`settling` 会先于终态生命周期事件发布。如果阶段发布或解码失败，应保持既有 Session 生命周期和传输恢复行为。

## 5. 任务进度关键事件的字段与语义

构建进度面板时，优先使用下面这组事件，不要靠解析 `assistant.text` 反推状态。

### 5.1 运行与 Prompt 生命周期

| 事件 | `data` 主要字段 | 进度语义 |
| --- | --- | --- |
| `session.started` | 无或 `{}` | Session 本轮执行开始（需 `contextualLifecycle`） |
| `run.started` | `modelBindings?`、`correlation?`；SSE 上 Server 额外装饰 `task: { executionID, status: "running", taskStartedAt }` | 一轮 Run 开始。`runID` 即 `executionID`；`task.taskStartedAt` 可作为耗时起点 |
| `prompt.queued` / `prompt.submitted` | `{ promptID, executionID, status, errorCode?, correlation? }` | Prompt 已入队或已提交（`status` 对应 `NexumPromptQueueStatus`） |
| `prompt.steered` / `prompt.delivered` | 同上 | Prompt 被引导注入或在安全边界交付执行 |
| `prompt.completed` / `prompt.failed` / `prompt.cancelled` | 同上（`failed` 可带 `errorCode`） | 单个 Prompt 条目生命周期结束 |
| `run.usage` | `modelCalls`、`promptTokens?`、`completionTokens?`、`contextTokens?`、`contextTokenSource?`、`contextTokenConfidence?`、`contextTokenBreakdown?`、`estimatedPromptTokens?`、`promptTokenDelta?`、`modelBindings?` | 紧邻 `run.settled` 前发布的用量与上下文体量回报，适合展示 token 消耗而非进度百分比 |

### 5.2 工具调用：两组事件的配合

工具相关有 4 个事件，**它们描述同一次工具调用，不是四个独立任务**：

| 事件 | 触发条件 | `data` 字段 |
| --- | --- | --- |
| `tool.request` | 每次工具调用都发 | `{ toolCallID, toolName, action, resource, input }`（`input`/`resource` 已做敏感信息脱敏） |
| `tool.started` | 需 `contextualLifecycle` | `{ toolCallID, toolName }` |
| `tool.result` | 每次工具结果都发 | `{ toolCallID, ok, output, errorCode?, status? }`（含脱敏后的 `output`） |
| `tool.completed` | 大多数情况需 `contextualLifecycle`（少数前置拒绝分支如 plan mode 限制会无条件发） | `{ toolCallID, ok, errorCode?, status? }`（**不含 `output`**） |

面板推荐用法：

- 统计"调用了哪些工具、哪些正在运行"：以 **`tool.request`（或统一用 `tool.started`）按 `toolCallID` 建表**，以 `tool.result` / `tool.completed` 中**先到的终态结果**将对应 `toolCallID` 标记完成并移除运行中状态。两组事件都到也没关系，按 `toolCallID` 幂等覆盖即可。
- 不要同时把 `tool.request` 和 `tool.started` 各计为一次调用，否则会翻倍。
- 想展示工具输出摘要：从 `tool.result.data.output` 读取；`tool.completed` 只带状态不带输出。

### 5.3 模型重试与上下文压缩

- `model.attempt`：`{ attempt, maxRetries }`，第几次尝试（从 1 开始）。
- `model.retry`：`{ attempt, maxRetries, delayMs, errorCode?, willRetry: true, role?, model? }`。只更新"正在重试（第 N/M 次，等待 delayMs）"提示，**不要渲染成新消息或新任务**。成功后用下一次模型输出或 `run.settled` 清除重试提示。
- `context.compaction.started` / `completed` / `failed`：上下文压缩阶段指示；压缩期间长任务仍在运行，不要当成 Session 终态。

### 5.4 SubAgent 事件（父 Session 流上的子任务进度）

所有 `subagent.*` 事件的 `sessionID` 都是 `parentSessionID`，核心 `data`（`NexumSubagentEventData` 及实现扩展字段）：

| 字段 | 说明 |
| --- | --- |
| `parentSessionID`、`childSessionID` | 父子 Session ID；可用 `childSessionID` 单独订阅子 Session 的 SSE 看流式细节 |
| `name`、`label?`、`taskPreview?` | 子 Agent 名称、展示标签与任务预览 |
| `mode` | `"continuable"` 或 `"one_shot"` |
| `status` | `"starting" \| "running" \| "completed" \| "failed" \| "cancelled" \| "inactive"` |
| `depth` | 嵌套深度 |
| `taskID?`、`dispatchID?`、`acceptanceCriteria?` | 关联的编排任务 ID、派发 ID 与验收标准（由具体发布路径决定是否存在） |
| `executionID?`、`runID?` | 子 Agent 当前/最近执行与运行 ID（注意与信封上的父 `runID` 区分，读 `data.executionID`） |
| `elapsedMs?`、`lastEventAt?`、`activityState?` | 已运行耗时、最后活跃时间与活动状态（`subagent.heartbeat` / `subagent.progress` 常用来刷新存活与活跃状态） |
| `failureCode?`、`attempt?`、`executionEpoch?`、`missedAttempts?`、`resultID?` | 失败码、重派次数、代次、漏失尝试次数与结果 ID |

进度语义：

- `subagent.progress` / `subagent.heartbeat` 主要表达"子任务还在推进/存活"和当前状态，**不携带统一的 0–100 百分比字段**，不要伪造精确百分比。
- 子任务的粗粒度状态流转用 `subagent.started` → `subagent.progress` → `subagent.completed` / `failed` / `cancelled`；完成后需要验收的编排任务仍以 `state.orchestrations.verifiedTasks` 为准。

### 5.5 Run / Session 终态与 `session.recovery.pending`

一次 Run 正常终态时，Core 按 `contextualLifecycle` 与结果类型发布：

- `run.completed` / `run.failed` / `run.cancelled` / `run.timeout`：`data` 含 `elapsedMs?`、`timeoutMs?`、`eventCount?`、`failureCode?`、`failureFingerprint?`、`terminalState?` 等，SSE 上还会被装饰 `data.task`。
- `session.completed` / `session.failed` / `session.cancelled`：Session 状态终态。
- `run.usage`：紧邻 `run.settled` 之前发布。
- `run.settled`：`data.result` 通常为 `"completed" | "failed" | "cancelled" | "timeout"`，**在 `session.recovery.pending` 场景下实际值为 `"recovery_waiting"`**（当前 Protocol `NexumRunSettledEventData.result` 联合类型尚未列入该值，客户端代码应按 string 兼容）。Server 会给 `run.settled` 装饰 `data.task`（含 `taskElapsedMs` / `status`）。它是解除本轮 busy、重试锁和按钮 loading 的权威结算事实。

特别注意 `session.recovery.pending` → `run.settled(result: "recovery_waiting")` 这一对帧：

1. 父模型回合结束了，但 Goal 还没验证通过（`recovery: "goal_supervisor"`），或编排子任务还没全部完成（`recovery: "orchestration_waiting"`）。
2. 随后 Session 状态变为 `idle`，`state.task.status` 通常变为 `"waiting"`，但 `state.orchestrations` 仍在且状态为 `waiting_children` 等。
3. 子任务结算后 Runtime 会通过 Outbox 自动唤醒父 Session，开始新的 Run。
4. 因此进度面板**不能在 `run.settled` 时把整个任务标为完成或停止订阅**，必须检查 `data.result === "recovery_waiting"` 或刷新 `state` 看 `orchestrations` / `goals` 是否仍在进行。

## 6. Execution Journal 与 `orchestration.*` 事实

### 6.1 查询方式与结构

通过 `client.experimental.nexum.session.journal({ sessionID, executionID })` 或 HTTP `GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal` 查询，返回 `res.data.entries`。

- 这里的 `executionID` 参数：**查编排计划事实时传父执行 ID**（父 Run 的 `executionID`，可从 `state.task.executionID`、`prompt` 提交响应的 `executionID` 或 `run.started` 的 `data.task.executionID` 获得）。编排 Journal 都记录在 `plan.parentExecution.executionID` 下。
- Journal 条目结构：

```json
{
  "journalID": "j_...",
  "sessionID": "session_...",
  "executionID": "父 executionID",
  "sequence": 3,
  "type": "orchestration.delegation.started",
  "occurredAt": "2026-12-26T00:00:00.000Z",
  "data": { "planID": "plan_...", "delegationID": "del_...", "childSessionID": "child_...", "executionID": "子 executionID" }
}
```

- Journal 的 `sequence` 是该 **Execution Journal 内的序号**，与 SSE `event.sequence` 是两套独立编号，不能互相比较。
- Journal 接口目前是 HTTP 拉取（append-only 列表），没有对应的 WebSocket/SSE Journal 流；需要实时更新时，用 SSE / 快照事件触发节流拉取或定时轮询。

### 6.2 Journal 全部条目类型

`NexumExecutionJournalEntry.type` 定义在 `packages/nexum-protocol/src/index.ts`：

| 分组 | 类型 |
| --- | --- |
| 执行主流程（`execution.*`） | `execution.claimed`、`execution.started`、`execution.step.started`、`execution.step.completed`、`execution.tool.completed`、`execution.permission.resolved`、`execution.compaction.started`、`execution.compaction.completed`、`execution.compaction.failed`、`execution.completed`、`execution.failed`、`execution.cancelled` |
| 编排计划与委派（`orchestration.*`） | `orchestration.plan.accepted`、`orchestration.delegation.started`、`orchestration.worker_done`、`orchestration.delegation.completed`、`orchestration.delegation.failed`、`orchestration.delegation.cancelled`、`orchestration.workspace.integrated`、`orchestration.workspace.cleaned`、`orchestration.plan.completed`、`orchestration.plan.failed`、`orchestration.plan.cancelled` |

核心编排条目的 `data` 字段：

| Journal `type` | `data` 主要字段 | 含义 |
| --- | --- | --- |
| `orchestration.plan.accepted` | `{ planID, plan }` | 计划被接受并落盘。`plan` 含 `tasks`（任务定义、依赖、验收标准）、`delegations` 等原始计划结构 |
| `orchestration.delegation.started` | `{ planID, delegationID, childSessionID, executionID }` | 某次委派真正启动子执行；这里 `data.executionID` 是**子执行 ID** |
| `orchestration.worker_done` | `{ planID, taskID, delegationID, dispatchID, executionID, executionEpoch, outcome, failureCode? }` | 某个 worker 的某次 dispatch 回报了结果（`outcome` 等） |
| `orchestration.delegation.completed` / `failed` / `cancelled` | `{ planID, delegationID, failureCode? }` | 委派整体进入终态；只有 `completed` 才贡献已验收任务数 |
| `orchestration.workspace.integrated` / `cleaned` | `{ planID, ... }`（含委派/workspace 关联字段） | 子工作区集成完成 / 清理完成 |
| `orchestration.plan.completed` / `failed` / `cancelled` | `{ planID }` 等 | 整个编排计划进入终态 |

**`worker_done` 不等于任务验收完成。** 一个任务可能经历多次失败重派（`executionEpoch` / `attempt` 递增）后才有多次 `worker_done` 记录；也可能一次委派覆盖多个 `taskID`。计算"完成了几个任务"时应使用 `state.orchestrations` 的 `verifiedTasks`（后端按 `delegation.state === "completed"` 对应的计划 `taskIDs` 去重计算），而不是数 `worker_done` 条数。`orchestration.worker_done` 和 Journal 适合展示任务动态时间线、重派记录和交付摘要。

## 7. 快照组合：Session state、Goal、Orchestration、SubAgent

### 7.1 `state` 快照字段与进度计算

`GET /api/nexum/session/{sessionID}/state`（`stateRes.data`）包含：

| 字段 | 类型 | 在进度面板中的作用 |
| --- | --- | --- |
| `session` | `NexumSession` | 会话基础信息：`status`（`idle/running/completed/failed/cancelled`）、`name`、`goalMode` 等 |
| `lastSequence` | number | Event Hub 当前最后序号；**订阅 SSE 的起点游标** |
| `task` | `NexumTaskTimingSummary`（可选） | 最近一次/当前执行的计时摘要：`executionID`、`status`（`"running" \| "waiting" \| "final"`）、`taskStartedAt?`、`taskCompletedAt?`、`taskElapsedMs?`、`correlation?` |
| `orchestrations` | `NexumOrchestrationState[]`（有编排时返回） | 编排聚合进度，见下表 |
| `goals` | `NexumGoal[]` | 当前 Session 的持久化 Goal 列表及验证状态 |
| `queuedPrompts` | `NexumPromptQueueItem[]`（可选） | 排队中的 Prompt（含 `promptID`、`status`、`text`） |
| `pendingPermissions` / `pendingQuestions` | 数组 | 当前待审批权限与待回答反问；非空时提示用户需要交互，不要误报为卡死 |
| `recoveryRequired` | 数组 | 重启后需要恢复的交互项（`status` 为 `recovery_required` 或 `orphaned`） |
| `canContinue` / `canCancel` | boolean | 是否可继续（如历史以 user/tool 结尾）/ 是否可取消 |

`orchestrations` 每一项（`NexumOrchestrationState`）：

| 字段 | 说明 |
| --- | --- |
| `planID` | 计划 ID |
| `state` | `"validated" \| "running" \| "waiting" \| "waiting_children" \| "recovering" \| "cancelling" \| "blocked" \| "completed" \| "failed" \| "cancelled"`。`waiting_children` 表示父回合已歇、正在等子任务；`recovering` 表示正在恢复监督 |
| `totalTasks` | 计划任务总数（`plan.tasks.length`） |
| `verifiedTasks` | 已完成（`delegation.state === "completed"`）的委派所对应的计划任务 ID 去重数量 |
| `activeChildren` | 当前 `running` 的子执行数 |
| `queuedChildren` | 排队等待并发槽位的委派数（并发上限默认 8） |
| `failedChildren` | 当前 `failed` 的委派数 |
| `updatedAt` | 编排最近更新时间 |

面板指标换算建议：

- **编排总进度百分比**：`totalTasks > 0 ? Math.round(verifiedTasks / totalTasks * 100) : 0`。非终态时即使数字到 100 也建议同时展示 `state`（避免提前庆祝），`state === "completed"` 才是计划完成。
- **子执行概览**：`运行中 activeChildren / 排队 queuedChildren / 失败 failedChildren`。
- **耗时显示**：`task.status === "running"` 用 `Date.now() - Date.parse(task.taskStartedAt)` 每秒刷新；`task.status === "final"` 直接显示 `task.taskElapsedMs`；`task.status === "waiting"` 显示"等待子任务/Goal 验证"并继续累计或显示上次回合耗时。
- **当前是否有交互阻塞**：`pendingPermissions.length + pendingQuestions.length > 0` 时置顶提示。

### 7.2 Goal 快照与进度语义

`NexumGoal` 字段：`goalID`、`objective`、`successCriteria`（验收标准数组）、`status`、`progress?`（**文本摘要，不是百分比数字**）、`executionID?`、`createdAt`、`updatedAt`、`startedAt?`、`completedAt?`、`verification?`（`{ status: "pending" | "passed" | "failed", summary, evidence?, verifiedAt }`）、`failureCode?`。

Goal `status` 取值：`created`、`active`、`paused`、`blocked`、`completed`、`failed`、`cancelled`。

使用原则：

- Goal **没有 0–100 数值进度字段**。进度面板应展示 `status` 状态徽章 + `progress` 文本 + `verification.status`（特别是 `verification.status === "passed"` 才算真正完成验收），结合 `successCriteria` 列表展示验收标准。
- 只有 Goal 模式（Session `goalMode === true`）开启并创建 Goal 后才会走 Goal 验证循环。开关方式：
  - HTTP：`POST /api/nexum/session` 创建时传 `"goalMode": true`（请求体验证器支持），或创建后 `PUT /api/nexum/session/{sessionID}/goal-mode` body `{ "enabled": true }`。
  - 注意：当前 `client.experimental.nexum.session.create` 实现只透传 `directory`、`name`、`mode`、`sessionPrompt`、`sessionSkills`，**会丢弃 `goalMode` 和 `extensionContext`**。用 Client 创建时请改用 HTTP 直接创建，或创建后调用 HTTP `PUT .../goal-mode` 开启。
- Goal 相关 HTTP 操作与 Client 方法一一对应（`createGoal` / `updateGoal`（更新 `progress` 文本）/ `pauseGoal` / `resumeGoal` / `replaceGoal` / `verifyGoal`（传 `passed`、`summary`、`evidence`）/ `cancelGoal`）。涉及状态变更的操作支持 `idempotencyKey`。
- Goal 状态变化不会单独发一个 `goal.updated` SSE 事件类型，面板应在 `run.settled`、`session.recovery.pending`、定时器或 `onGap` 恢复时顺带刷新 `state.goals`。

### 7.3 子任务明细列表怎么拿

`state.orchestrations` 只给聚合计数，不给每个任务的名称/标题/状态列表。要画"任务清单列表"，组合下面两个来源：

1. **子 Agent 实时列表**（推荐首选）：
   - `client.experimental.nexum.subagent.list({ parentSessionID: sessionID })` → `res.data.subagents`（注意 `subagent` 与 `session` 同级，位于 `client.experimental.nexum` 下）。
   - 每项（`NexumSubagentCatalogItem`）包含 `childSessionID`、`name`、`label?`、`taskPreview?`、`status`、`startedAt?`、`completedAt?`、`elapsedMs?`、`failureCode?`、`attempt?`、`lastEventAt?` 等。
   - 用 `subagent.*` SSE 事件触发节流刷新该列表；点击某子任务时可用 `client.experimental.nexum.subagent.detail({ parentSessionID, childSessionID })` 或直接订阅子 Session SSE 查看其内部工具与文本流。
2. **Journal 原始计划结构**（需要展示任务依赖、验收标准、原始任务 ID 时补充）：
   - 拉父 `executionID` 的 Journal，从最近的 `orchestration.plan.accepted` 的 `data.plan` 读取 `plan.tasks` 与 `plan.delegations`。
   - 用 `orchestration.delegation.started` 建立 `delegationID ↔ childSessionID` 映射，再和 `subagent.list` 的 `childSessionID` 对齐，即可把计划任务标题/验收标准与实时子 Agent 状态放在同一行展示。

## 8. 断线恢复与 Client `events()` 行为细节

### 8.1 标准恢复顺序

页面刷新、网络断开或 `410` 游标过期后，按固定顺序恢复：

```text
1. GET /session/{id}/state
     → 拿到 session.status、task、orchestrations、goals、queuedPrompts、pending*、lastSequence
2.（对话界面才需要）GET messages 最新一页，按 snapshotID 向上分页
     → 用 canonical history 恢复消息正文，不要用事件窗口反推完整对话
3. 用第 1 步的 lastSequence 订阅 SSE：?afterSequence={lastSequence}
     → 只应用 sequence > lastSequence 的事件，按 eventID 去重
4. 增量事件到达
     → 更新流式文本/工具卡片/子任务状态；在 run.settled / 编排事件后节流刷新 state 校准聚合数字
```

`state` 的 `lastSequence` 若大于本地已记录游标，说明本地漏了事件；优先从服务器 `lastSequence` 或本地游标回放（未过期时用 `replayEvents` 补拉），不要用旧快照硬拼增量。

### 8.2 Client `session.events()` 内部行为（源码语义）

`client.experimental.nexum.session.events({ sessionID }, options)` 不是简单的一次性 HTTP 读取，它的实际行为是：

- **跳过传输帧**：自动忽略 `sequence === 0` 的事件，yield 给调用方的都是业务事件（带正整数 `sequence`）。
- **自动去重与游标推进**：内部维护 `lastSequence`（初始为 `options.afterSequence ?? 0`）和 `lastEventId`（初始为 `options.afterEventID`）；`sequence <= lastSequence` 的事件直接丢弃；重连请求自动携带 `afterSequence=lastSequence` 与 `Last-Event-ID`。
- **长连接跨 Run 持续产出**：收到 `run.settled` 或 `session.*` 终态后**不会立刻 break**，只要底层 SSE 流还开着就会继续 yield 后续事件（例如编排子任务完成后唤醒的下一轮 Run）。只有在底层流结束时，若本轮连接中见过终态事件（`session.completed/failed/cancelled`、`run.settled`、`run.timeout`），生成器才正常结束返回；否则视为"终态前断开"进入重连。想主动结束循环请传 `AbortSignal`（`options.signal`）。
- **自动重连**：默认 `maxReconnects = 3`、`maxReconnectTimeMs = 30_000`、`reconnectBaseDelayMs = 250`、`reconnectMaxDelayMs = 5_000`，采用指数退避加随机抖动（0.75–1.25 倍）。重连次数或总时长耗尽后抛 `NexumClientError`，`code = "NEXUM_TRANSPORT_ERROR"`。
- **哪些错误不重试**：非传输类 `NexumClientError` 直接抛出——**包括 `410`（`code = "NEXUM_EVENT_CURSOR_EXPIRED"`）和 `400`**。这些错误必须由外层捕获，重新拉 `state` 后用新的 `afterSequence` 重新调用 `events()`。
- **`onGap` 事件空洞恢复**：当收到 `event.sequence > lastSequence + 1` 时触发 `options.onGap({ sessionID, expectedSequence, receivedSequence })`。
  - 回调内应拉取 `state`（以及 messages）重建面板，并返回快照覆盖的最高 `sequence`（数字或 `{ sequence, terminal?: boolean }`）。
  - Client 会把 `lastSequence` 设为该返回值、清除 `lastEventId`，从 `afterSequence = recovery.sequence` 重新发起 SSE 订阅（因此快照已覆盖的事件不会再 yield）。
  - 返回 `{ sequence, terminal: true }` 会直接结束迭代（适用于快照显示 Session 已到终态且无需继续监听）。
  - 回调未提供或返回空、游标非法，或同一轮恢复后再次遇到 gap，会抛 `code = "NEXUM_EVENT_GAP"` 的错误。因此生产代码即使传了 `onGap`，外层循环也应兜底捕获 `NEXUM_EVENT_GAP` 并做完整快照重建。
- **短连接/测试**：`closeOnStreamEnd: true` 时，底层流结束直接正常返回，不重连。

### 8.3 `replayEvents`：JSON 分页补事件

不适合维持 SSE 或需要手动补窗口时，可用有限回放接口：

```ts
const page = await client.experimental.nexum.session.replayEvents({
  sessionID,
  afterSequence: lastSequence,
  limit: 100,
})
// page.data: { events, cursor: { oldestSequence, latestSequence }, nextSequence, hasMore }
for (const event of page.data.events) {
  // 应用事件（仍需自行按 sequence 去重）
}
if (page.data.hasMore) {
  // 下一页继续传 afterSequence: page.data.nextSequence - 1
}
```

它同样受 256 条保留窗口限制，游标过早会返回 `410`（此时按 `data.snapshot` 重建）。

## 9. 任务进度面板完整示例

下面是一个可直接运行的 TypeScript 示例（如 `bun run progress-panel.ts <sessionID>`），把 **SSE 实时事件 + `state` 快照（`task` / `orchestrations` / `goals`）+ SubAgent 列表 + Journal 时间线**组合在一起，并处理了跨 Run 长连接、`recovery_waiting`、断线重连、`410` 游标过期和 `onGap` 空洞恢复。

```ts
import { Nexum, NexumClientError } from "nexum-ai/client"
import type { NexumSessionState, NexumSubagentCatalogItem } from "nexum-ai/protocol"

const baseUrl = process.env.NEXUM_URL ?? "http://127.0.0.1:4097"
const sessionID = process.argv[2] ?? "<SESSION_ID>"

const client = Nexum.make({ baseUrl })

type PanelModel = {
  snapshot?: NexumSessionState
  subagents: readonly NexumSubagentCatalogItem[]
  runningTools: Map<string, string>
  retryNotice?: string
  lastEventType?: string
  lastSequence: number
  journalSummary: string[]
}

const model: PanelModel = {
  subagents: [],
  runningTools: new Map(),
  lastSequence: 0,
  journalSummary: [],
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined

// 拉取权威快照与子 Agent 列表；用于首次加载、节流校准和异常恢复
async function refreshSnapshot(): Promise<void> {
  const [stateRes, subagentRes] = await Promise.all([
    client.experimental.nexum.session.state({ sessionID }),
    client.experimental.nexum.subagent.list({ parentSessionID: sessionID }),
  ])
  model.snapshot = stateRes.data
  model.subagents = subagentRes.data.subagents
  if (stateRes.data.lastSequence > model.lastSequence) {
    model.lastSequence = stateRes.data.lastSequence
  }
  // 快照已反映最新工具终态时，清理不再需要的临时运行态由事件继续增量维护
  render()
}

// 节流刷新，避免密集 subagent.progress / 工具事件打爆 HTTP 接口
function scheduleRefresh(delayMs = 300): void {
  if (refreshTimer) return
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined
    void refreshSnapshot().catch((error) => console.error("刷新快照失败:", error))
  }, delayMs)
}

// 拉取父执行 Journal 中的编排事实，生成时间线摘要（不需要高频轮询）
async function refreshJournal(): Promise<void> {
  const executionID = model.snapshot?.task?.executionID
  if (!executionID) return
  const res = await client.experimental.nexum.session.journal({ sessionID, executionID })
  model.journalSummary = res.data.entries
    .filter((entry) => entry.type.startsWith("orchestration."))
    .slice(-12)
    .map((entry) => `${entry.occurredAt.slice(11, 19)} ${entry.type} ${JSON.stringify(entry.data ?? {})}`)
}

function applyEvent(event: { type: string; sequence: number; eventID: string; data?: unknown }): void {
  if (event.sequence <= model.lastSequence) return // 去重与乱序保护
  model.lastSequence = event.sequence
  model.lastEventType = event.type
  const data = (event.data ?? {}) as Record<string, unknown>

  // 工具开始/结束：统一按 toolCallID 幂等维护，不重复计数
  if (event.type === "tool.started" || event.type === "tool.request") {
    const toolCallID = typeof data.toolCallID === "string" ? data.toolCallID : undefined
    if (toolCallID) model.runningTools.set(toolCallID, String(data.toolName ?? "tool"))
  }
  if (event.type === "tool.completed" || event.type === "tool.result") {
    const toolCallID = typeof data.toolCallID === "string" ? data.toolCallID : undefined
    if (toolCallID) model.runningTools.delete(toolCallID)
  }

  if (event.type === "model.retry") {
    model.retryNotice = `模型重试中：第 ${data.attempt}/${data.maxRetries} 次`
  }
  if (event.type === "assistant.text" || event.type === "run.started") {
    model.retryNotice = undefined
  }

  // 聚合进度数字（verifiedTasks）由后端算好，遇到这些事实时节流拉 state 校准
  if (
    event.type === "run.settled" ||
    event.type === "session.recovery.pending" ||
    event.type === "session.completed" ||
    event.type === "session.failed" ||
    event.type === "session.cancelled" ||
    event.type.startsWith("subagent.") ||
    event.type.startsWith("prompt.")
  ) {
    scheduleRefresh()
  }
  render()
}

function render(): void {
  const s = model.snapshot
  const orchestrations = s?.orchestrations ?? []
  const lines: string[] = []
  lines.push(`=== Session ${sessionID} | status=${s?.session.status ?? "unknown"} | cursor=${model.lastSequence} ===`)

  if (s?.task) {
    lines.push(`当前执行: executionID=${s.task.executionID} status=${s.task.status} startedAt=${s.task.taskStartedAt ?? "-"}`)
  }
  if (orchestrations.length === 0) {
    lines.push("编排计划: 暂无（普通单 Agent 任务）")
  }
  for (const o of orchestrations) {
    const percent = o.totalTasks > 0 ? Math.round((o.verifiedTasks / o.totalTasks) * 100) : 0
    lines.push(
      `编排 ${o.planID} [${o.state}]: 已验收 ${o.verifiedTasks}/${o.totalTasks} (${percent}%) | ` +
        `子任务 运行中=${o.activeChildren} 排队=${o.queuedChildren} 失败=${o.failedChildren}`,
    )
  }
  for (const g of s?.goals ?? []) {
    lines.push(
      `Goal [${g.status}] 验证=${g.verification?.status ?? "-"}: ${g.objective}` +
        (g.progress ? ` | 进展: ${g.progress}` : ""),
    )
  }
  if (model.subagents.length > 0) {
    lines.push("子 Agent 列表:")
    for (const sub of model.subagents) {
      lines.push(`  - [${sub.status}] ${sub.label ?? sub.name} (${sub.taskPreview ?? sub.childSessionID})`)
    }
  }
  if (model.runningTools.size > 0) {
    lines.push(`正在执行的工具: ${[...model.runningTools.values()].join(", ")}`)
  }
  if (model.retryNotice) lines.push(model.retryNotice)
  const pendingCount = (s?.pendingPermissions.length ?? 0) + (s?.pendingQuestions.length ?? 0)
  if (pendingCount > 0) lines.push(`注意：有 ${pendingCount} 个权限/反问待用户处理`)
  if (model.journalSummary.length > 0) {
    lines.push("最近编排 Journal:")
    for (const line of model.journalSummary) lines.push(`  ${line}`)
  }
  console.clear()
  console.log(lines.join("\n"))
}

async function main(): Promise<void> {
  await refreshSnapshot()
  await refreshJournal().catch(() => undefined)

  let controller = new AbortController()
  process.on("SIGINT", () => controller.abort())

  // 外层循环兜底处理：410 游标过期、NEXUM_TRANSPORT_ERROR 重连耗尽、NEXUM_EVENT_GAP
  while (!controller.signal.aborted) {
    try {
      for await (const event of client.experimental.nexum.session.events(
        { sessionID },
        {
          afterSequence: model.lastSequence,
          signal: controller.signal,
          onGap: async ({ expectedSequence, receivedSequence }) => {
            console.error(`检测到事件空洞 ${expectedSequence}..${receivedSequence}，执行快照恢复`)
            await refreshSnapshot()
            // 快照已经覆盖到 model.lastSequence，Client 会从 afterSequence=该值 重新订阅，
            // 快照之后新产生的事件会被正常推送到
            return model.lastSequence
          },
        },
      )) {
        applyEvent(event)
      }
      // 流正常结束（见过终态且底层流关闭）：短暂等待后刷新快照，若任务仍在编排等待中则继续监听
      await refreshSnapshot()
      const hasActiveWork =
        model.snapshot?.session.status === "running" ||
        (model.snapshot?.orchestrations ?? []).some((o) =>
          !["completed", "failed", "cancelled"].includes(o.state),
        )
      if (!hasActiveWork) break
      await new Promise((resolve) => setTimeout(resolve, 500))
    } catch (error) {
      if (controller.signal.aborted) break
      const isRecoverable =
        (error instanceof NexumClientError &&
          (error.code === "NEXUM_TRANSPORT_ERROR" || error.code === "NEXUM_EVENT_CURSOR_EXPIRED" || error.code === "NEXUM_EVENT_GAP")) ||
        error instanceof Error
      if (!isRecoverable) throw error
      console.error("事件流中断，重建快照后重连:", error)
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await refreshSnapshot()
      controller = new AbortController()
      process.on("SIGINT", () => controller.abort())
    }
  }
}

void main()
```

示例里几个刻意的设计点：

1. **SSE 只负责"快"和"细"**（工具在跑哪个、模型是否重试、子 Agent 事件触发），**`verifiedTasks/totalTasks` 等聚合数字统一以 `state` 快照为准**，通过节流刷新（300ms）保证准确且不压垮服务。
2. **`onGap` 返回 `model.lastSequence`**：只要 `refreshSnapshot()` 更新了 `model.lastSequence`（`state.lastSequence`），Client 就会以该游标重新订阅。如果返回的游标没有覆盖已到达事件之前的空洞，Client 重订阅后可能再次触发 gap（源码限制同一轮只恢复一次），所以外层 `while` 捕获 `NEXUM_EVENT_GAP` 后还会做一次完整快照重建兜底。
3. **编排期间不提前退出**：外层 `while` 在流意外正常结束时检查 `session.status` 和 `orchestrations` 是否还有非终态计划；只有真正没有活跃工作（或用户 `Ctrl+C`）才停止。
4. **想知道整个任务何时彻底结束**：
   - 普通任务：`session.completed` 且随后 `state.session.status === "completed"`。
   - 编排任务：`orchestrations` 中计划进入 `completed`（或 `failed` / `cancelled`），且对应 Goal（如有）`status === "completed"` 且 `verification.status === "passed"`。中途的 `run.settled`（尤其 `result === "recovery_waiting"`）都不算整体完成。

### 9.1 纯 HTTP / curl 排查组合

不方便跑 TS 脚本时，用以下命令手动组合排查进度：

```bash
BASE=http://127.0.0.1:4097
SID=<SESSION_ID>

# 1. 看聚合进度、Goal、task 计时和当前 lastSequence（取 .data）
curl -s "$BASE/api/nexum/session/$SID/state"

# 2. 看实时 SSE（从 state 的 lastSequence 开始）
curl -N "$BASE/api/nexum/session/$SID/events?afterSequence=0"

# 3. 不订阅 SSE 时，用 JSON 分页回放拉取事件
curl -s "$BASE/api/experimental/nexum/session/$SID/events?afterSequence=0&limit=50"

# 4. 看子 Agent 列表（每个子任务的名称、状态、耗时、失败码）
curl -s "$BASE/api/experimental/nexum/session/$SID/subagents"

# 5. 看编排 Journal（EXECUTION_ID 填父执行 ID，即 state.data.task.executionID）
curl -s "$BASE/api/experimental/nexum/session/$SID/executions/<EXECUTION_ID>/journal"

# 6. 看 Goal 详情与验收证据
curl -s "$BASE/api/experimental/nexum/session/$SID/goals"
```

## 10. Plugin Hook 与外部事件订阅怎么选

`plugin-integration.zh-CN.md` 和 `plugins.zh-CN.md` 讲的是同一批 Runtime 事实在 **Plugin Hook** 通道里的消费方式。和本文 SSE 的区别如下：

| 维度 | Session SSE / Client `events()` | Plugin Hook（`nexum.plugin-hook.v1`） |
| --- | --- | --- |
| 运行位置 | 任意客户端进程（浏览器、CLI、后端服务），跨进程 HTTP | Nexum Server 进程内加载的 Plugin |
| 订阅声明 | 连指定 `sessionID` 的 SSE URL 即可 | 在 Manifest `exports` 声明 `kind: "hook"` 和 `events: [...]`，在 `handle(event)` 消费 |
| 事件字段名 | 信封 `event.type`，`event.data` | 回调对象字段为 `eventType`（不是 `type`），并附带创建 Session 时传入的 `extensionContext` |
| 可靠性与游标 | 有 `sequence`、`Last-Event-ID`、`afterSequence` 重放与 256 条窗口、`410` 恢复语义 | 无 SSE 游标概念；Hook 异常被隔离并记入 Plugin 诊断，不阻塞 Agent 主运行 |
| 典型用途 | 任务进度面板、聊天 UI、外部监控台 | 用量/计费统计、审计落库、把运行事件转发到企业消息队列 |

一句话选型：**给人看的实时进度面板用 SSE + 快照组合；给后端记账/审计/转发用 Plugin Hook，并在 Plugin 内自己做好事件幂等与持久化。**

## 11. 相关入口

- [Session 会话能力](session.zh-CN.md)（Session CRUD、页面恢复协议、Continue/Cancel）
- [需求编排 Plugin](requirement-orchestration.md)（编排生命周期、并发屏障、恢复与 Watchdog）
- [Plugin 接入指南](plugin-integration.zh-CN.md)（`nexum.plugin-hook.v1` Hook 声明与消费）
- [Plugin 能力参考](plugins.zh-CN.md)（Hook 事件订阅与 `extensionContext` 示例）
- [UI 交互协议](../ui/interaction-protocol.zh-CN.md)
- [UI 状态与恢复](../ui/states.zh-CN.md)
- [Runtime 运行流程](../architecture/runtime-flow.zh-CN.md)
- [Nexum HTTP API](../../apis/nexum.zh-CN.md)
- 权威源码：[`packages/nexum-protocol/src/index.ts`](../../packages/nexum-protocol/src/index.ts)、[`packages/nexum-client/src/index.ts`](../../packages/nexum-client/src/index.ts)、[`packages/nexum-server/src/index.ts`](../../packages/nexum-server/src/index.ts)、[`packages/nexum-server/test/server.test.ts`](../../packages/nexum-server/test/server.test.ts)

## 1.4.0 事件补充

- **`orchestration.task.updated`**（`NexumOrchestrationTaskUpdatedEventData`）携带 `{ planID, task, progress }`，其中 `progress` 是完整的 `NexumOrchestrationState` 快照，`task` 为当前运行任务（无运行中则取首个任务）。Runtime 只在状态/任务指纹变化时发布。客户端按 `planID` 合并，忽略 `updatedAt` 更旧的快照，并保留已落盘的任务终态。
- **结构化终态错误**：终态事件在兼容 `failureCode` 与 `failureFingerprint` 的同时携带 `error`（还可能有 `primaryError`/`recoveryError`）。`error` 包含 `code`、`type`、安全 `message`、`retryable`、`recoverable`、`recoveryAction`、`phase`、`fingerprint` 与白名单 `diagnostics`。
- **续跑判断与 Goal 恢复**：`run.failed`、`session.failed`、`run.settled` 以及恢复负载提供 `continuationAvailable`。`session.recovery.pending` 使用 `recovery: "goal_supervisor"`，原因可为 `verification_incomplete`、`no_progress`、`unrecoverable_failure`（编排等待仍为 `orchestration_waiting` / `required_children_active`）。恢复等待会发出 `session.recovery.pending` 和 `result: "recovery_waiting"` 的 `run.settled`：此时不要停止订阅或标记完成。只有 `session.completed` 且 `goalVerified === true` 才是验收通过的 Goal 完成。
