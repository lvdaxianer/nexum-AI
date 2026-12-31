# Session 会话能力

[English](session.md) · 简体中文 · [日本語](session.ja-JP.md) · [한국어](session.ko-KR.md) · [Español](session.es.md) · [Português (Brasil)](session.pt-BR.md) · [繁體中文](session.zh-TW.md)

状态：现状基线

权威来源：`packages/nexum-core/src/index.ts`、`packages/nexum-persistence/src/session-store.ts`、`packages/nexum-persistence/src/message-store.ts`、`packages/nexum-server/src/index.ts`

最后核对：2026-11-24

## 1. Session 是什么

Session 是一个绑定工作目录的可恢复运行容器。它保存最小会话元数据、Agent 模式和 canonical 消息历史；模型临时注入的角色提示词、Skill 系统消息、项目上下文和工具定义不自动写入 canonical 历史。

Session 元数据的公共形状如下：

| 字段        | 类型                                                  | 语义                             |
| ----------- | ----------------------------------------------------- | -------------------------------- |
| `id`        | `string`                                              | Session ID，创建时生成且稳定     |
| `name`      | `string`                                              | 展示名称；创建时缺省为工作目录名 |
| `directory` | `string`                                              | 规范化后的绝对工作目录           |
| `status`    | `idle \| running \| completed \| failed \| cancelled` | 当前生命周期状态                 |
| `mode`      | `plan \| build`                                      | Agent 模式；缺省为 `build`       |
| `goalMode`  | `boolean`                                             | 是否开启目标模式；缺省为 `false` |
| `createdAt` | `string`                                              | ISO 时间                         |
| `updatedAt` | `string`                                              | 最近一次元数据或状态变更时间     |

创建时 `directory` 必须是非空绝对路径，并通过目录校验器；名称为空会被拒绝。Session 列表按更新时间倒序返回。

## 2. 最小使用流程

如果通过 TypeScript Client 使用 Server，Session 的完整调用链是：

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  name: "demo",
  mode: "plan",
  goalMode: true,
})

await client.experimental.nexum.session.prompt({
  sessionID: session.id,
  text: "检查这个项目的目录结构",
})

for await (const event of client.experimental.nexum.session.events({
  sessionID: session.id,
})) {
  console.log(event.type, event.data)
}
```

角色提示词不放在 `session.prompt` 中。它属于 Runtime 级别的配置，通过 `rolePrompt` 设置；`prompt.text` 只表示用户这一次提交的任务。Coding Loop 会自动把内置默认角色提示词、自定义角色提示词、历史消息、用户输入、Skill 和工具定义组合后交给模型。自定义角色提示词是追加层，不会覆盖默认的复杂任务识别和 subAgent 协作能力。

## 3. Session API 查询

当前 stable 聊天 admission 方法位于 `client.session`：`prompt`、`messages`、`continue`、`fork` 和 `model`。Session 生命周期、state、events、Permission/Question 及其他管理方法仍位于 `client.experimental.nexum.session`；对应 HTTP 路由已经稳定在 `/api/nexum`。HTTP/SSE 调用方可以在 [Nexum Runtime API](../../apis/nexum.zh-CN.md) 中查询对应的 URL、请求体、响应和错误码。

如果页面需要显示会话列表，先调用 `list()`。该列表只包含顶级 Session；通过子代理接口创建的子 Session 仍可使用已知 `id` 或父 Session 的子代理接口查询，但不会重复出现在顶级列表中。用户点击某个会话后，把返回的 `id` 保存为当前 `sessionID`，再交给 [ChatSurface](../modules/nexum-chat-surface.zh-CN.md) 或自定义聊天页面。不要把 `name` 当作唯一标识，切换和后续请求都使用 `id`。

| 方法                     | 参数                                                   | 返回值                      | 用途                                              |
| ------------------------ | ------------------------------------------------------ | --------------------------- | ------------------------------------------------- |
| `create(input)`          | `directory` 必填；`name`、`mode`、`goalMode` 可选       | `NexumSession`              | 创建一个绑定工作目录、Agent 模式和可选目标模式的会话 |
| `list()`                 | 无                                                     | `NexumSession[]`            | 查询当前 Runtime 的顶级会话列表，子 Session 不重复展示 |
| `fork(input)`            | `sessionID` 必填；`name`、`idempotencyKey` 可选       | `NexumSession`              | 复制元数据和 canonical 历史，创建新的 Session      |
| `state(input)`           | `sessionID` 必填                                       | `NexumSessionState`         | 查询状态、运行中的 `activity` 阶段、待处理权限/反问和事件游标 |
| `messages(input)`        | `sessionID` 必填；`before`、`limit`、`snapshotID` 可选 | `NexumSessionMessages`      | 分页读取消息历史                                  |
| `update(input)`          | `sessionID`、`name` 必填                               | `NexumSession`              | 修改会话展示名称                                  |
| `setMode(input)`         | `sessionID`、`mode` 必填                               | `NexumSession`              | 在空闲时切换 Plan / Build 模式                    |
| `delete(input)`          | `sessionID` 必填                                       | `{ id, deleted: true }`     | 删除会话及其历史、交互和事件                      |
| `prompt(input)`          | `sessionID`、`text` 必填；`idempotencyKey` 可选         | `{ status: "accepted" }`    | 提交用户任务并异步启动运行                        |
| `continue(input)`        | `sessionID` 必填；`idempotencyKey` 可选                 | `{ status: "accepted" }`    | 从可恢复的 User/Tool 上下文继续                  |
| `cancel(input)`          | `sessionID` 必填                                       | `{ status: "cancelled" }`   | 取消当前运行和待处理交互                          |
| `model(input)`           | `sessionID`、模型选择必填                              | `NexumSession`              | 空闲时更换固定的 Session 模型快照                 |
| `events(input, options)` | `sessionID` 必填；`afterSequence`、`signal` 可选       | `AsyncIterable<NexumEvent>` | 订阅实时事件，并支持断线续订                      |

### Session Skill binding

Session Skill binding 同样以 Session 为边界，但与全局 Skill 注册分离：

| 方法 | 参数 | 返回值 | 用途 |
| --- | --- | --- | --- |
| `skills.list({ sessionID })` | `sessionID` | `NexumSessionSkill[]` | 查询 binding 状态和安全 Skill 摘要 |
| `skills.enable({ sessionID, skillID })` | `sessionID`、`skillID` | `NexumSessionSkill` | 经过 `skill.use` 权限后，启用全局 ready Skill |
| `skills.disable({ sessionID, skillID })` | `sessionID`、`skillID` | `{ skillID, disabled: true }` | 只删除当前 Session 的 binding |

启用后的 binding 会在下一次模型请求前自动 reconcile。它不会写入
canonical history，元数据也不包含 Skill 原文、可执行函数、连接对象或
凭据。全局 Skill 缺失或不是 ready 时，binding 返回 `unavailable` 并跳过
调用；其他 Session 不受影响。

调用 `fork()` 会从源 Session 创建新的独立会话。返回值中的 `data.id`
（或 Client 解包后的 `id`）就是新会话 ID；后续使用该 ID 调用
`state`、`messages`、`events` 和 `prompt`。每次成功调用都会生成
新的 ID。提供 `idempotencyKey` 时，重复请求返回同一个目标 Session；相同 key 携带不同参数会返回 `NEXUM_IDEMPOTENCY_CONFLICT`。

### 参数怎么理解

| 参数            | 含义                        | 从哪里获得                                                 |
| --------------- | --------------------------- | ---------------------------------------------------------- |
| `sessionID`     | 目标会话的唯一标识          | `create()` 返回的 `session.id`，或 `list()` 返回的会话记录 |
| `directory`     | Agent 可以工作的绝对目录    | 宿主应用选择的项目目录                                     |
| `name`          | 给用户看的会话名称          | 应用标题或项目名称，可后续修改                             |
| `mode`          | Agent 的 Plan / Build 行为边界 | `plan` 只允许读取和写入 `.nexum/plans/`；`build` 保留完整执行能力 |
| `goalMode`      | 是否开启目标模式            | 创建时传 `true` 直接开启；省略时为 `false`                 |
| `text`          | 用户本次要 Agent 完成的任务 | 输入框、任务队列或业务请求                                 |
| `before`        | 历史分页的结束位置          | 上一次 `messages()` 返回的分页游标                         |
| `limit`         | 一次读取的历史条数          | 页面按需设置，服务端有最大值                               |
| `snapshotID`    | 历史分页使用的快照          | 第一次 `messages()` 返回的 `snapshotID`                    |
| `afterSequence` | 从哪个事件序号之后继续接收  | `state().lastSequence` 或本地已处理的最大序号              |

嵌入式调用方可以在实例化 Application Runtime 时配置 `defaultAgentMode`。
`session.create()` 显式传入的 `mode` 优先于 Runtime 默认值；两者都未指定时由 Core 使用 `build`。

### Prompt 幂等和模型快照

Prompt 在执行前先持久化 admission。对可能重试的提交，调用方应发送稳定的
`idempotencyKey`（或 `Idempotency-Key` Header）。同一 Session、同一操作和同一
payload 的重复请求会复用原结果，不会追加重复的 canonical user message；不同
payload 返回 `409 NEXUM_IDEMPOTENCY_CONFLICT`。Continue 和 Fork 遵循相同规则。

Session 创建时由 Server 固定当前模型配置快照；Runtime 默认模型后续变化不会影响
已有 Session。`model()` 只能在空闲时更新快照，并发布不含凭据的
`session.model.changed` 审计事件。模型不可用时返回
`NEXUM_MODEL_SNAPSHOT_UNAVAILABLE`，不会破坏既有历史。

### Session 和 Prompt 的关系

```text
create({ directory, name, mode, goalMode })
          ↓
      session.id
          ↓
prompt({ sessionID, text })
          ↓
  Coding Loop 读取 Session 历史
          ↓
  组合角色提示词、Skill、工具和上下文
          ↓
        ModelPort
          ↓
   文本、工具、权限、Question 和终态事件
```

### Goal object 生命周期

Goal object 是持久化的长任务记录，与 Session 的 `goalMode` Permission 策略开关
分离。每个 Goal 拥有稳定的 `goalID`、objective、success criteria、progress、
execution identity、生命周期状态和 verification evidence。状态包括 `created`、
`active`、`paused`、`blocked`、`completed`、`failed` 和 `cancelled`。

调用方可以通过实验性 Goal 路由创建、查询、更新、pause、resume、replace、verify
和 cancel。pause、resume、replace、cancel 支持 `Idempotency-Key`；网络重试会回放
原结果，不会创建第二次 execution，也不会改变已终态 Goal。验证失败时 Goal 保持
blocked，并返回 caller-safe 摘要；模型文本本身不能直接完成 Goal。

### GoalRun 监督器字段来源

目标模式受理一个 Prompt 时，Core 会在 execution journal 中创建一个持久化
`GoalRun`，自动续跑和重启恢复都复用同一个身份。各字段来自不同边界：

| 字段 | 来源 | 持久化事实 |
| --- | --- | --- |
| `objective` | 受理时的原始 `prompt.text`，不能被模型总结替换 | `goal.started` |
| `criteria[]` | 显式 Goal 的 `successCriteria`，以及结构化编排任务/委派的验收条件 | `goal.criteria.frozen` |
| `progress` | 由验收观察、编排状态和 Session 活动推导，不由模型一句“完成了”决定 | Goal 状态与运行快照 |
| `evidence[]` | 验收器返回的测试、工具、子任务等结构化证据；模型 prose 不算证据 | `goal.evidence.recorded` |
| `lastDecision` / `noProgressCount` | 确定性监督器决策和稳定观察指纹 | `goal.decision` |

监督器只允许 `continue`、`recover`、`completed`、`blocked`、`cancelled` 或
`needs_attention`。只有验收通过、证据非空且所有冻结条件通过，才允许发布
`session.completed`。不完整或可恢复结果会继续复用同一个 Session/GoalRun；重复的
无进展观察最终进入 `needs_attention`，不会无限空转。ChatSurface 会区分验收检查中、
继续推进、恢复中、需要关注和目标已验收。

## 4. 生命周期

Core 只允许以下状态转移：

```text
idle ───────→ running ───────→ completed
  │              │               │
  └────────────→ cancelled       ├────→ running（继续）
                                 ├────→ running（继续）
                                 └────→ running（继续）

running ─────→ failed
```

更精确地说：`idle` 可以进入 `running` 或 `cancelled`；`running` 可以进入 `completed`、`failed` 或 `cancelled`；三个终态都允许在有可继续上下文时重新进入 `running`。重复设置同一状态是幂等的，其他转移返回 `invalid_transition`。

一次 Prompt 的运行边界如下：

1. Server 校验 Session 存在并受理 Prompt。
2. Core 先将用户消息写入 canonical history，再进入 `running`。
3. 模型输出、工具调用、Question、Permission 和上下文压缩在同一 Session 的事件序列中推进。
4. 正常输出进入 `completed`；取消进入 `cancelled`；未恢复的运行错误进入 `failed`。
5. 运行结束后释放本地运行占用；新的 Prompt 或 Continue 需要重新受理。

同一个 Session 同时只能有一个活动运行。重复 Prompt、Continue 或并发启动会得到 `NEXUM_SESSION_RUN_CONFLICT`，调用方应保留当前 UI 状态并等待终态或执行取消。

Plan 模式下 Core 会在 Permission 之前拦截业务文件写入、Shell、MCP 和
Skill 管理调用，因此不能通过自定义客户端、提示词或已有权限规则绕过。
运行中的 Session 不允许切换模式；切换请求返回
`NEXUM_SESSION_RUN_CONFLICT`。

## 5. Canonical 消息历史

消息历史由 `MessageStore` 按 Session 保存，支持以下角色：

- `system`：需要跨 Prompt 保留的系统消息，可带 `sourceID`。
- `user`：用户输入。
- `assistant`：文本、推理内容和工具调用。
- `tool`：与工具调用 ID 关联的工具结果。

运行时只把 canonical history 作为恢复基础。角色 Prompt、Skill 内容和项目上下文是本轮模型请求的临时注入；上下文压缩生成的 canonical summary 才会写回历史。

历史读取使用 stable 端点 `GET /api/nexum/session/{sessionID}/messages`，返回 `index`、`message`、`total`、`hasMore`、`nextBefore` 和 `snapshotID`。分页读取使用 `before`，默认 `limit=50`，最大 `100`；当客户端携带的 `snapshot` 已失效时，服务返回 `NEXUM_HISTORY_SNAPSHOT_EXPIRED`，客户端应丢弃旧游标并从新快照重新分页。

Session 删除是组合清理：先拒绝正在运行的 Session，再删除消息历史、pending Interaction、事件历史和 Session 索引。删除不存在的 Session 返回 `NEXUM_SESSION_NOT_FOUND`；删除失败不得只从 UI 列表移除而不提示调用方。

## 6. 页面恢复协议

推荐的恢复顺序：

1. 调用 `GET /api/nexum/session/{sessionID}/state` 获取 Session 快照、`canContinue`、pending Permission/Question 和 `lastSequence`。
2. 调用 messages 端点加载最新一页 canonical history；需要向上滚动时使用同一 `snapshotID` 分页。
3. 使用 `lastSequence` 订阅 `GET /api/nexum/session/{sessionID}/events`，只接受更大的 sequence。
4. 先用 history 恢复可见对话，再用事件修正流式文本、思考、工具卡片和运行状态。

`state` 和 history 是两个独立读取模型：state 表示当前快照，history 表示可见对话，SSE 表示运行过程。不要用“最后一段文本”推断 Session 是否完成，也不要把事件流当作唯一历史来源。

## 7. 查询列表和切换回显

使用 ChatSurface 时，切换回显的最小流程是：

```text
session.list()
      ↓
用户点击某个 session.id
      ↓
selectedSessionID 更新
      ↓
ChatSurface(sessionID={selectedSessionID})
      ↓
自动读取 state + messages，并订阅 events
```

如果页面自己渲染消息，则需要分别调用 `state({ sessionID })`、`messages({ sessionID })` 和 `events({ sessionID }, { afterSequence })`。`state`、历史和事件是三个不同的读取模型，不能只靠 `list()` 的 Session 元数据回显聊天内容。

## 8. Continue、Cancel 与失败处理

- `canContinue` 只有在最后一条 canonical 消息是非空 `user` 或 `tool` 消息时才为真。
- Continue 是 stable 操作；Session 正在运行时返回 `NEXUM_SESSION_RUN_CONFLICT`，没有可恢复上下文时返回 `NEXUM_SESSION_NOT_CONTINUABLE`。
- Cancel 会中止活动 Coding Loop、取消待处理权限，并将仍处于 `idle` 或 `running` 的 Session 置为 `cancelled`。
- 已完成或已失败的 Session 不会因为普通 Cancel 被伪造为取消；调用方应以最终状态和事件为准。
- 重启后文件 Store 会把遗留的 `running` Session 恢复为 `idle`，避免把进程死亡误认为仍有活动运行；事件和 canonical history 仍可按各自 Store 的持久化能力恢复。

## 9. 相关入口

- [事件与 SSE 能力](events.zh-CN.md)
- [Runtime 运行流程](../architecture/runtime-flow.zh-CN.md)
- [UI 状态与恢复](../ui/states.zh-CN.md)
- [完整前后端案例](../examples/full-stack-chat.zh-CN.md)
- [Client Session 方法](../modules/nexum-client.zh-CN.md#session-方法参数)
- [ChatSurface 参数](../modules/nexum-chat-surface.zh-CN.md#chatsurface-参数)
- [Nexum HTTP API](../../apis/nexum.zh-CN.md)
- [Session Core 测试](../../packages/nexum-core/test/session.test.ts)
- [Server Session/历史测试](../../packages/nexum-server/test/server.test.ts)

## Goal 监督、完全访问与类型化失败

- Goal 模式创建并复用同一个持久化 `GoalRun`：冻结 `objective` 与 `criteria[]`，只记录验证边界的 `evidence[]`，由确定性 Supervisor 给出 `continue`、`recover`、`completed`、`blocked`、`cancelled`、`needs_attention`（默认 `maxNoProgressCount` 为 3）。无持久 Goal 的普通问答答完即收敛；默认 Workbench 跳过隐式意图分类模型；已批准计划直接执行；结构化 Question 采用 Goal 自动回答默认值；OS/Host/Sandbox 硬边界不变。
- 全局策略规则 `{ scope: "global", action: "*", resource: "*", effect: "allow" }` 表示完全访问，可越过危险工具的 `ask` 降级，但匹配到的显式 `deny` 仍优先。Goal 模式的交互自动处理与这条策略规则是两层独立机制。
- 失败负载使用统一 `error`（`NEXUM_*` 错误码，如 `NEXUM_MODEL_NETWORK_ERROR`，兜底 `NEXUM_INTERNAL_ERROR`）并携带 `continuationAvailable`。客户端应依据 `continuationAvailable`、`recoverable` 和 `recoveryAction` 分支处理，而不是对任意失败文本盲目重试。

Goal 模式恢复统一通过 `session.recovery.pending`（`recovery: "goal_supervisor"`）上报。
