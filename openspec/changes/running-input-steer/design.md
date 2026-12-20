# Design

## Context

参见 `proposal.md` 的 Why。当前 Core/Server 已提供 `/steer` 及其 Prompt Queue 生命周期；缺口位于 Surface Adapter 与 ChatSurface：Adapter 没有 steer 方法，ChatSurface 把 `running` 与 Permission/Question 等待状态统一视为不可输入。

## Goals / Non-Goals

**Goals:**

- 让 composer 的可用性由“是否有未完成的本地 admission 请求”和“是否存在待处理交互”决定，而不是由后台执行是否仍在运行决定。
- 在 UI 边界明确区分 ordinary prompt 与 steer，并复用现有 `ChatMessageInput`，避免重复定义消息、Skill 和附件结构。
- 让失败恢复沿用现有发送失败路径，保证文本、Skill 引用和附件不丢失。
- 保留现有事件流和 Session snapshot 作为队列状态的权威来源。

**Non-Goals:**

- 不修改 Server 路由、Core 队列调度或 steer 的安全边界。
- 不把 `retrying`、Permission、Question 等状态重构成新的 Session 状态类型。
- 不提供队列列表、取消已 steer Prompt 或单独的“普通排队”按钮。

## Decisions

### 1. Adapter 增加独立的 `steerMessage`

在 `ChatProtocolAdapter` 增加可选的 `steerMessage(input: ChatMessageInput): Promise<void>`，默认实现映射到已生成客户端的稳定 `session.steer`。独立方法比让 `sendMessage` 隐式判断运行状态更清晰：宿主注入 adapter 可以显式表达能力，ChatSurface 也能在运行期间缺少 steer 能力时返回可恢复错误，而不会误把转向降级成普通 prompt。

备选方案是让 Adapter 内部自行读取 Session 状态并在 `sendMessage` 中分流。该方案把状态判断和 UI 语义隐藏在传输层，难以测试，也会让同一个方法在不同宿主中产生不同的 admission 语义，因此不采用。

### 2. 使用两个独立的 composer gate

保留 `busy` 作为本地 admission gate，只在当前 `sendMessage` 或 `steerMessage` Promise settle 前阻止重复提交。新增一个面向交互的 gate，仅在 `awaiting permission` 或 `awaiting question` 时阻止 composer；`running` 和 `retrying` 不再属于输入锁定状态。

这样可以允许用户在后台执行期间编辑下一条指令，同时仍避免在待决策交互时把普通文本误当作权限或问题回答。

### 3. `sendPrompt` 在 admission 前快照，按状态选择 API

发送函数先读取原始文本、结构化 Skill 引用和附件快照，然后根据提交前的 Session 状态选择 ordinary prompt 或 steer。成功后清空草稿；失败时恢复快照并展示错误。运行期间不立即伪造一个“已交付”消息，只依赖既有 prompt lifecycle 事件和 state snapshot 恢复队列状态；这样不会把 queued/steered 的事实重复写入 ChatSurface 本地消息流。

### 4. 交互文案区分普通发送和转向

在现有 locale catalog 中增加运行中提示和 steer admission 成功文案，发送按钮仍保持同一操作入口，避免用户在流式回答期间寻找第二个输入框。文案仅描述“已加入当前任务/正在调整方向”，不承诺已经打断当前工具执行。

### 5. 测试优先覆盖协议分流和恢复

先为 Adapter 的 steer mapping 写失败测试，再为 ChatSurface 的 source/behavior contract 写失败测试，覆盖运行中选择 steer、idle 选择普通 prompt、busy 防重复和 steer 失败恢复。最后运行 package focused tests、类型检查和浏览器慢任务回归。

## Risks / Trade-offs

- [运行中 Adapter 不支持 steer] → 不静默降级；返回明确错误并恢复草稿，要求宿主升级 adapter 能力。
- [steer 被接受但事件尚未到达] → UI 只显示 admission 成功提示，队列状态继续由 SSE/state snapshot 恢复。
- [retrying 状态对应的恢复边界复杂] → 仅开放 composer，不改变 retry/recovery 执行逻辑；异常仍沿用 steer 失败恢复路径。
- [用户连续快速发送多条方向调整] → `busy` 只保护单次请求；每次请求完成后允许下一次发送，顺序由服务端 Prompt Queue 负责。
- [附件进入 steer 后的兼容性] → 复用既有 `ChatMessageInput` 和 Server steer payload，不引入新的附件编码或本地缓存格式。

## Migration Plan

1. 发布 Adapter 和 ChatSurface 的兼容扩展；未运行中的调用方行为不变。
2. 启动工作台后，空闲发送走普通 Prompt，运行中发送走 steer。
3. 若需要回滚，只回滚 ChatSurface/Adapter 提交即可恢复原来的运行中禁用输入行为；Server/Core 无需回滚。
