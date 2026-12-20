# Design

## Context

当前 Nexum 的 subAgent 由 Core 直接创建子 Session 并异步运行，模型 Provider 则由 `nexum-integrations` 以模型请求/流式输出的方式接入。两类能力的边界尚未统一：Core 不能描述外部 CLI Agent 的会话、事件和恢复，外部 Agent 也无法自然接入现有的 subagent 事件回传和 Durable Inbox。现有 `subagent-runtime`、模型 Adapter Registry、事件流和执行恢复能力必须继续兼容。

## Goals / Non-Goals

**Goals:**

- 建立厂商无关的 Agent Adapter、Agent Session、Task、Dispatch、Artifact 和 Event 契约。
- 将现有 fork 实现包装为 `LocalForkAdapter`，保持已有 subAgent 生命周期和 UI 回传。
- 通过独立 Adapter 接入 Codex app-server、Claude SDK/stream-json、DeepSeek ACP 和外部 HTTP Agent。
- 让 Core 通过角色、能力、健康状态和评分选择 Agent，并由 Runtime 校验模型提出的路由结果。
- 让多个 Agent 通过 DAG、Durable Inbox 和有序事件协作，支持依赖唤醒、失败阻塞、重试和幂等。
- 保存 Provider Session binding，支持同一逻辑 Agent 的 resume、干净 retry、fork 和跨厂商摘要恢复。
- 为外部 webhook/reactive wakeup、Diff Review 和 Fleet 性能门禁提供结构化边界。

**Non-Goals:**

- 不实现工作区隔离、自动代码合并或自动投票共识。
- 不让 Core 依赖任何供应商 SDK、CLI 参数、ACP 或 app-server 类型。
- 不把现有模型 API Provider 直接当作 CLI Agent；模型调用和 Agent 执行保持分层。
- 不要求单元测试依赖真实厂商登录、网络或本地 CLI 安装。

## Decisions

### 1. 用双层契约区分抽象和线协议

Protocol 层定义稳定的公共语义：`AgentDescriptor`、`AgentRequirements`、`AgentSession`、`AgentEvent`、`Task`、`Dispatch`、`Artifact` 和错误分类。Adapter 层再把公共语义映射到 Codex、Claude、DeepSeek 或外部 HTTP 的具体线协议。

选择该方案是为了让 Core 面向抽象，并允许供应商协议独立演进。将供应商协议直接放进 Core 会导致每个新 Agent 都修改调度器和 Session 状态机。

### 2. 保留 LocalForkAdapter 作为兼容入口

现有 subAgent fork 能力不重写为新的执行引擎，而是实现统一的 `AgentAdapter`/`AgentSession` 端口。这样既保留现有父子 Session、结果通知、权限和 UI 行为，也能让新适配器复用同一套 Core 生命周期。

### 3. Provider Session 与 Nexum Task/Dispatch 分离

`Task` 表达逻辑工作，`Dispatch` 表达一次执行尝试，`AgentSession` 表达一次 Provider 对话。Codex 的 `threadId`、Claude 的 provider session ID 或外部 Agent 的 opaque session ID 只存于 `AgentBinding`，不取代 Nexum 的 Task 或 Session ID。

这允许同一任务在 Codex 会话中 resume，也允许换成 Claude 时创建新的 Provider Session 并消费结构化 checkpoint。

### 4. 采用“硬过滤 + 评分 + Policy”的 Agent 选择

模型只提出任务角色、能力要求和候选意图。Runtime 先检查注册状态、角色、能力、凭证、权限和健康状态，再根据角色匹配、历史成功率、延迟、成本和用户偏好评分。用户显式选择优先；fallback 必须由任务策略允许。

这比让模型直接调用任意 Adapter 更安全，也比单一全局分数更可解释。

### 5. 复用 Durable Inbox，不创建第二套消息事实源

Agent 协作消息和依赖唤醒都进入已有的持久化 Inbox；事件流负责观察，Inbox 负责未消费事实。Coordinator 事务性结算上游 Dispatch、保存 Artifact、推进 DAG，并将可消费事件投递给下游 Session。Agent 只在 step/idle 安全边界消费消息。

### 6. 结构化事件是 Agent 回传和 UI 展示的唯一桥梁

Adapter 不直接依赖 ChatSurface。Codex 的 `item/agentMessage/delta`、工具调用和 `turn/completed` 等事件由 Adapter 转成 Nexum `AgentEvent`，再由 Core/Server 持久化、投递 SSE 和生成父 Session 的 `subagent.result.ready`。这样父 Agent 和 ChatSurface 看到同一份事实。

### 7. API 注册只注册描述和安全引用

外部 Agent 注册接口只保存 Agent ID、协议版本、endpoint、角色、能力、健康策略和 `authRef`。凭证由安全凭证端口在请求边界解析，不进入公开目录、事件、日志或持久化配置。HTTP Adapter 要求 request ID、delivery/idempotency key、超时和 bounded retry。

### 8. 用协议 fixture 测试厂商适配器

Codex、Claude 和 DeepSeek 的单元测试使用录制/脚本化的 provider transport fixture，覆盖启动、增量消息、工具、问题、完成、失败、取消和恢复。真实 CLI 的 smoke test 可以单独运行，但不作为默认检查前置条件。

## Risks / Trade-offs

- [Risk] Provider 事件语义不完整或版本漂移 → Adapter 使用版本化 dialect、能力协商和稳定错误分类，Core 只消费公共事件。
- [Risk] Provider 已接受 prompt 但 Nexum 尚未持久化完成 → 保存 `lastAcceptedInputID`/`lastSettledTurnID`，恢复前查询或使用 checkpoint，禁止盲目重发。
- [Risk] 多 Session 事件发布造成无效唤醒 → Inbox 事件去重、状态变化过滤和 Fleet Perf Gate 统计无效通知。
- [Risk] 外部 HTTP Agent 不可靠或重复投递 → delivery ID、幂等键、超时、有限重试和可恢复 failed 状态。
- [Risk] 模型路由选择了不适合的 Agent → 硬约束过滤、最低评分、可解释选择记录和显式 fallback policy。
- [Risk] 新协议与旧 subagent UI 不兼容 → 先映射到现有 `subagent.*` 事件和安全摘要，不改变 UI 对旧事件的解释。

## Migration Plan

1. 先加入 Protocol 契约、FakeAdapter 和 Registry，不改变现有 fork 路径。
2. 将现有 fork 包装为 `LocalForkAdapter`，通过现有 subagent 测试和 `bun run check` 验证兼容性。
3. 逐个接入 Codex、Claude、DeepSeek 和 HTTP Adapter，每个 Adapter 独立 fixture 和恢复测试。
4. 接入 Agent Selector、DAG 和 Durable Inbox 协作；默认保守启用，保留 LocalFork fallback。
5. 增加外部 trigger、Review 和性能门禁，完成文档、客户端生成和全量验证。

回滚时可以关闭新 Adapter/Selector 的注册，只保留 `LocalForkAdapter`；已有 Session 和 subagent 事件不需要迁移。

## Open Questions

无。供应商具体事件字段在各 Adapter 任务中通过 fixture 固化，不会改变本设计的边界。
