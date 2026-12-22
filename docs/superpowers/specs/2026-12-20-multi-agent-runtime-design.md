# Multi-Agent Runtime 设计

## 目标

Nexum 将 subAgent 从“直接 fork 一个本地 Session”提升为协议驱动的 Agent Runtime。Core 只处理统一抽象和任务协作；Codex、Claude、DeepSeek、本地 fork 以及 API 注册的外部 Agent 均通过独立 Adapter 接入。

## 分层边界

```text
Schema
  ↓
Protocol：Agent/Task/Event/Adapter 的公共契约
  ↓
Core：Registry、Selector、DAG、Inbox、Session 生命周期
  ↓
Application/Server：组合、认证、HTTP/SSE、持久化绑定
  ↓
Integrations/Adapters：Codex、Claude、DeepSeek、HTTP、LocalFork
```

Core 不得依赖具体厂商名称、CLI 参数、SDK 类型、ACP 或 app-server 细节。Adapter 只负责启动/连接 Provider、发送输入、翻译事件和管理 Provider Session。

## 统一 Agent 模型

```text
AgentDescriptor
  ├── agentID
  ├── adapterID
  ├── roles
  ├── capabilities
  ├── models
  ├── score
  └── availability

AgentAdapter
  ├── describe
  ├── launch
  ├── resume
  ├── health
  └── close

AgentSession
  ├── send
  ├── events
  ├── interrupt
  └── close
```

Adapter 只表达“如何通信”；Role、Capability、Score 和 Policy 由 Registry/Selector 管理。同一厂商可以承担多个角色，同一角色也可以由多个厂商承担。

## 首批适配器

- `LocalForkAdapter`：包装现有本地 fork，作为兼容路径。
- `CodexAdapter`：使用 Codex app-server，保存 `threadId`，支持 thread start/resume/fork 和结构化事件。
- `ClaudeAdapter`：使用 Claude SDK/stream-json，归一化文本、工具、审批、问题和子任务事件。
- `DeepSeekAdapter`：使用 DeepSeek Harness ACP，归一化 ACP session/update 和模型/思考选项。
- `HttpAgentAdapter`：连接通过 API 注册的外部 Agent，要求协议版本、认证引用、请求幂等和事件流能力。

Codex、Claude、DeepSeek 代表三种不同的本地 Agent 协议形态；通用 HTTP Adapter 用于验证外部扩展，而不是将外部供应商实现写入 Core。

## Agent 选择

模型可以提出角色和候选，但不能直接调用任意 Adapter。Runtime 必须执行硬过滤，再进行评分：

```text
TaskRequirements
  ↓
硬约束：角色、能力、认证、权限、健康状态
  ↓
评分：角色匹配、能力匹配、历史成功率、耗时、成本、用户偏好
  ↓
主 Agent + fallback
  ↓
Adapter.launch
```

用户显式选择优先于模型路由；不可用 Agent 只能在允许 fallback 时切换。普通任务默认选择一个 Agent，race/ensemble 由明确的任务策略开启。

## DAG 与事件协作

```text
Task A
  ↓ task.completed + artifacts
Task B
  ↓ task.completed
Task C
```

`Task` 表达逻辑任务和依赖，`Dispatch` 表达一次执行尝试，`AgentSession` 表达 Provider 对话。Coordinator 事务性结算 Dispatch，保存 Artifact，再推进下游 Task。

消息进入持久化 Inbox，不直接打断正在运行的 LLM step。Agent 在 step/idle 安全边界消费 `dependency.ready`、`ask`、`reply` 和控制消息。事件必须具备 event ID、关联 ID、顺序、ack、重试和幂等语义。

## Provider Session 恢复

Nexum Session、Dispatch 和 Provider Thread 分开建模：

```text
Nexum Session → Agent Binding → providerSessionId/threadId
```

同一逻辑 Agent 继续执行时优先 resume 原 Provider Session；切换厂商、干净重试或 race 执行时创建新 Provider Session，并注入结构化 checkpoint。恢复前要校验最后已接受的 prompt/turn，禁止重复提交已接受的输入。

## 外部触发与 Review

外部事件先进入 Event Intake，再经过 Application 层 trigger 规则匹配和 Durable Inbox 投递。规则区分 actor action 与 state change，使用 subject/from 过滤，并使用 delivery ID 保证 webhook 重放幂等。

Diff Review 以结构化 `review_feedback` 进入 Session，不把评论拼成不可追踪的自然语言。评论绑定 base/head commit、文件和行区间；代码变更后依据 diff 文本重映射，无法可靠映射时标记 stale/ambiguous，不静默改到错误行。

## 性能与验证

多 Session 性能门禁使用合成 workload，记录事件发布、Store 通知、无效唤醒、订阅者空转和每 Chat 常驻内存。结果严格为 `PASS(0)`、`FAIL(1)` 或 `INCOMPLETE(2)`；只有热路径修改才运行完整门禁。

实现采用 TDD：先为协议契约、FakeAdapter、DAG 结算、Provider resume、事件幂等和适配器事件翻译建立测试，再实现具体适配器。真实 Codex/Claude/DeepSeek 登录不作为单元测试前置条件。

## 非目标

- 不处理工作区隔离。
- 不将供应商 SDK 或 CLI 细节放入 Core。
- 不在第一阶段实现多 Agent 自动代码合并或投票共识。
- 不把模型 Provider API 适配器误当作 CLI Agent Adapter。
