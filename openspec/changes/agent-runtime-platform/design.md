# Design

## Context

当前 Nexum 已有 Session、MessageStore、Coding Loop、ExecutionStore、RuntimeEvent/EventHub、Permission Broker、子代理 catalog、Skill/Plugin/MCP registry 和 ChatSurface 事件恢复能力。现有 execution claim 记录当前执行声明，EventHub 主要服务实时订阅和有限回放，子代理默认继承父目录，`goalMode` 主要影响权限策略，能力注册尚未形成统一 manifest/trust 契约。

本设计遵循 proposal.md 和各 capability delta：扩展现有端口与事件边界，不创建第二套 Session 状态机；所有实现放在 `agent-runtime` 集成分支的隔离 task worktree 中。

## Goals / Non-Goals

**Goals:**

- 让一个 Session 能够管理有稳定身份的 Prompt queue，并在安全边界执行 steer/cancel。
- 让执行事实可以持久化、回放、审计和从安全边界恢复。
- 让子代理拥有独立 workspace 生命周期。
- 让 Goal 成为可恢复的长任务实体，而不是权限开关的别名。
- 让 Skill、Plugin、MCP 的来源、digest、能力和 trust 可检查、可固定、可审计。
- 让 Web、CLI、ACP 共用同一套事件游标和 interaction request/reply 语义。

**Non-Goals:**

- 不承诺跨进程 exactly-once 或分布式 Session ownership。
- 不把所有模型 token delta 写入 durable journal。
- 不在本次变更中实现 marketplace、自动合并或完整 Tower 编排。
- 不用 trust 替代 Permission Broker，也不因 Goal 自动绕过显式 deny。
- 不重新实现 MessageStore、EventHub 或现有 Session lifecycle。

## Decisions

### 1. 以稳定 identity 贯穿控制和恢复

所有新增状态使用 `promptID`、`goalID`、`executionID`、`workspaceID`、`capabilityID` 和 `manifestDigest` 关联。控制请求先在 admission 边界校验并产生幂等结果，后续事件只引用已接受的 identity。

备选方案是直接使用 Session 状态和最后一条消息推断 Prompt；该方案无法支持多条排队输入、精确取消和断线恢复，因此不采用。

### 2. RuntimeEvent 负责实时传输，durable journal 负责不可约事实

复用现有 EventSink/EventHub 作为发布和订阅入口，增加一个由版本化事实记录组成的 durable journal。实时 delta、思考心跳等短生命周期数据仍可走 RuntimeEvent 或内存 projection；Prompt delivery、tool outcome、permission resolution、step boundary 和 terminal settlement 才进入 journal。

journal 与 MessageStore、ExecutionStore 分工如下：MessageStore 保存模型 canonical history，ExecutionStore 保存当前 claim 快照，journal 保存执行事实序列，projection 负责对外状态视图。任何单一 projection 丢失都可以从 journal 和 canonical history 重建。

### 3. Queue 只在安全边界交付

同一 Session 保持一个 active execution；正常 Prompt 进入 FIFO queue。steer 只改变未交付 Prompt 的交付顺序或在下一模型请求前注入；工具执行期间不伪造工具结果，取消通过现有 Abort/Permission cancellation 语义收敛。这样可以实现纠偏而不破坏工具和消息的一致性。

### 4. Workspace 作为子代理运行时资源

子代理 catalog 不再只记录 Session 关系，还记录 workspace identity、路径/worktree 引用、基线 revision 和 cleanup 状态。workspace 创建是 child activation 的一部分；创建失败不产生可运行 child。清理状态持久化并按 child terminal lifecycle 处理。

先支持独立目录/worktree 抽象，暂不把 review/merge 纳入本变更；后续 Tower 或 reviewer 可以消费同一 workspace metadata。

### 5. Goal 与 goalMode 分离

`goalMode` 继续表示 Session 的执行/权限策略。Goal object 保存 objective、success criteria、progress、execution linkage 和 lifecycle。Goal completed 必须能关联验证证据；模型文本只作为输入，不作为唯一完成依据。

### 6. Capability manifest 与 trust 统一声明，不统一授权

Skill、Plugin、MCP 使用同一组 manifest 概念：来源、版本、digest、能力、声明权限和 trust。各自 registry 继续保留其运行时语义；统一层只负责可检查身份和激活前治理。实际工具调用仍由 Permission Broker 决定。

### 7. Remote interaction 采用可重放 request/reply

Permission、Question 和新增控制 interaction 都有稳定 request identity、状态和 resolved result。客户端使用 eventID/sequence cursor 恢复，重复 reply 返回原结果，transport failure 不改变 Session business status。Web、CLI、ACP 适配层只消费此协议，不复制执行逻辑。

## Risks / Trade-offs

- [Risk] durable journal 与 RuntimeEvent 重复记录导致两个事实来源 → 只把不可推导事实写入 journal，并为 projection 指定唯一来源。
- [Risk] steer 在工具执行中引入半完成状态 → 仅允许安全边界转向，工具中止必须走现有取消语义。
- [Risk] journal 文件持续增长 → 采用版本化记录、按 Session 查询和后续可扩展的 compaction/retention；本次不伪造无限保留。
- [Risk] workspace 清理失败留下目录 → 持久化 cleanup 状态、提供幂等重试和安全摘要，不把残留当成活动 child。
- [Risk] trust 被误解为授权 → API 和 UI 明确分离 trust 与 Permission Broker，未知能力默认不能静默启用。
- [Risk] public Protocol 变更造成 Client 漂移 → 所有公开 HttpApi 变更同步生成 Client，并在 Protocol/Server/Client 测试中验证。
- [Risk] 变更面过大导致回归 → 按 T1-T6 分组，每组独立测试、审计和合并到 `agent-runtime`，不在基线分支直接工作。

## Migration Plan

1. 先扩展可选字段和事件类型，保持旧 Session、旧 execution claim、旧 Skill/MCP 记录可读取。
2. 依次落地 Prompt queue、journal、workspace、Goal、manifest/trust 和 remote interaction；每组从 `agent-runtime` 最新合并点创建 task worktree。
3. journal 读取旧数据时使用兼容迁移；无法安全解释的记录进入 caller-safe recovery 状态，不自动执行。
4. UI 和 Client 在服务端能力不可用时保持现有 Session 级行为，并通过 capability advertisement 选择新路径。
5. 通过完整 check、回放/恢复测试和协议生成检查后，将所有 task merge 保留在 `agent-runtime`。

## Open Questions

无。涉及行为边界的选择已在本设计中固定；后续实现可以在不改变规格和任务拆分的前提下选择具体文件和存储编码。
