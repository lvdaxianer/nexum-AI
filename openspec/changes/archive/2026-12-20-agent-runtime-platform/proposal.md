# Proposal

## Why

Nexum 已经具备 Session、Coding Loop、执行声明、子代理、Skill、Plugin、MCP 和 SSE 事件基础，但这些能力仍以单次执行和局部状态为主。长任务纠偏、进程重启恢复、并行子代理隔离、目标生命周期、扩展能力治理以及跨 Web/CLI/ACP 的交互协议还没有形成一套一致的 Agent Runtime 契约。

现在补齐这些边界，可以把 Nexum 从“可调用的 Coding Loop”提升为可协作、可恢复、可审计、可扩展的 Session Runtime，同时保持现有 Schema → Core/Protocol → Server 的依赖方向和 `feature-model-pools` 基线不变。

## What Changes

- 增加 Prompt 级 admission、queue、steer、cancel、delivery 和 terminal 生命周期；Session 级 cancel 保持兼容。
- 在现有 RuntimeEvent 和 execution claim 之上增加版本化 durable execution journal、replay 和安全边界 recovery。
- 为本地子代理增加 workspace 隔离元数据和独立执行目录，禁止默认复用父 Session 工作目录。
- 将 `goalMode` 与可恢复的 Goal object 分离，增加 Goal 的创建、暂停、恢复、取消、替换、验证和终态生命周期。
- 为 Skill、Plugin、MCP 统一能力 manifest、来源 digest、声明权限和 trust 状态，并让 Session 固定能力版本。
- 统一远程 event cursor、interaction request/reply、重连和重复响应语义，为 Web、CLI、ACP 共用。
- 对新增用户可见行为和风险执行路径提供现有 feature flag / permission policy 接入点；不降低显式 deny 和高风险工具确认要求。
- 公开 Protocol 或 Server HttpApi 发生变化时，同步生成 Client，不手工编辑生成文件。

## Capabilities

### New Capabilities

- 无。本次改动扩展现有 Session Runtime 能力边界，不引入与现有目录重复的新 capability。

### Modified Capabilities

- `session-prompt`: 增加 Prompt 级队列、转向、取消、交付和幂等生命周期。
- `session-execution-recovery`: 增加 durable journal、事件重放和以安全边界为基础的恢复记录。
- `subagent-runtime`: 增加子代理 workspace 隔离和 workspace 生命周期约束。
- `goal-mode`: 从权限策略开关扩展为与可恢复 Goal object 协同的 Session 目标生命周期。
- `headless-skill-registry`: 增加 Skill manifest、digest 和 trust 元数据治理。
- `mcp-runtime-registration`: 增加 MCP manifest、来源和 trust 元数据治理。
- `plugin-hook-protocol`: 增加能力激活、信任变化和审计事件边界。
- `headless-runtime-control`: 增加统一的 Prompt、Goal、interaction 和远程控制 API 语义。
- `session-transport-recovery`: 增加 durable event cursor、interaction replay 和跨 surface 恢复契约。
- `chat-surface`: 增加 Prompt queue、steer、Goal 生命周期和远程 interaction 的可操作展示。

## Impact

- 受影响代码：`packages/nexum-core`、`packages/nexum-protocol`、`packages/nexum-server`、`packages/nexum-client`、`packages/nexum-persistence`、`packages/nexum-application`、`packages/nexum-chat-surface`、`packages/nexum-cli`、相关测试和 API 文档。
- 可能新增持久化端口和版本化文件格式；现有消息历史、execution claim、事件序列和子代理 catalog 需要保持向后兼容。
- 公开 API 变更需要更新 Protocol、Server、Client 生成链路和对应文档。
- 运行时新增 queue、journal、workspace、Goal、manifest 和 interaction 状态；所有状态都必须有稳定 ID、幂等边界、caller-safe 错误和可测试的恢复语义。
