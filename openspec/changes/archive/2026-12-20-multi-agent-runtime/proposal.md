# Proposal

## Why

Nexum 已经具备本地 subAgent 的 fork、并发运行、持久化观察和结果回传能力，但执行入口仍然绑定在单一的本地 Session fork 模式，Core 也还没有统一表达 Agent 角色、能力、适配器、任务依赖和跨 Agent 事件的协议。现在引入分层的 Agent Runtime，可以在不污染 Core 的前提下接入 Codex、Claude、DeepSeek 以及通过 API 注册的外部 Agent，并让复杂任务通过 DAG 和持久化事件可靠协作。

## What Changes

- 在 Protocol 层定义厂商无关的 Agent、Adapter、Session、Task、Dispatch、Artifact 和 Event 契约。
- 在 Core 层引入 Agent Registry、角色/能力匹配、候选评分、DAG 依赖、事件投递和安全边界消费。
- 将现有直接 fork 的 subAgent 收敛为 `LocalForkAdapter`，保持现有行为和消息回传兼容。
- 增加首批 Agent Adapter：Codex app-server、Claude SDK/stream-json、DeepSeek ACP，以及通用 HTTP 外部 Agent Adapter。
- 支持通过 API 注册外部 Agent，并以能力、角色、健康状态和评分参与选择；外部 Agent 的凭证不进入公共目录或事件。
- 支持 Provider Session 的 resume、fork、retry 和 checkpoint，避免 Codex 等外部会话恢复时重复执行 prompt。
- 使用 Durable Inbox 和有序事件支持 Agent 之间的 ask/reply、依赖完成唤醒、失败阻塞和幂等重试。
- 增加外部 webhook/reactive wakeup 规则，区分 actor action 与 state change，并以 delivery ID 保证重放幂等。
- 将 Diff Review 反馈结构化为文件、commit、行区间和 diff 引用，并在代码变化后执行行号重映射。
- 增加多 Session/Fleet 性能门禁，区分 PASS、FAIL 和 INCOMPLETE，关注无效事件、无效唤醒、订阅通知和常驻内存。

## Capabilities

### New Capabilities

- `agent-adapter-runtime`: 统一 Agent Adapter、Provider Session、外部注册、事件归一化和会话恢复。
- `multi-agent-coordination`: 任务 DAG、Dispatch、角色/能力选择、评分、Durable Inbox 和跨 Agent 协作。
- `reactive-event-triggers`: 外部事件接入、触发规则、delivery 幂等和 reactive wakeup allowlist。
- `agent-review-feedback`: 结构化 Diff 行级反馈、Agent 回传和代码变更后的行号重映射。
- `agent-fleet-performance`: 多 Workspace/Session 的事件、唤醒和内存性能门禁。

### Modified Capabilities

本次变更保持现有 `subagent-runtime`、`model-adapter-registry`、`model-protocol-adapters`、`session-execution-recovery` 和 `execution-traceability` 的既有要求不变。新增 Agent Runtime 通过兼容端口复用这些能力，不修改已有能力的规范契约。

## Impact

- 主要影响 `packages/nexum-protocol`、`packages/nexum-core`、`packages/nexum-integrations`、`packages/nexum-application`、`packages/nexum-server`、`packages/nexum-client` 和 `packages/nexum-chat-surface`。
- 需要新增 Adapter/Registry/Coordinator 的单元测试、协议 fixture、恢复测试、DAG 并发测试、外部 API 幂等测试和 Fleet 性能测试。
- 需要为新增的 public HTTP API 生成客户端契约，并更新架构文档和模块边界文档。
- 不包含工作区隔离、自动合并多个 Agent 的代码、自动共识投票或具体厂商 UI 复制。
