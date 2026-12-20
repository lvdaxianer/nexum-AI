# Agent Runtime Platform 设计

## 背景

Nexum 已经具备 Session、Coding Loop、ExecutionStore、RuntimeEvent/EventHub、子代理、Skill、Plugin、MCP 和 ChatSurface 基础，但长任务协作仍以单次执行为中心：Prompt 不能按条目排队和转向，execution claim 不能提供完整事实时间线，子代理默认共享父目录，`goalMode` 只是权限策略，能力来源和版本缺少统一信任声明，远程 surface 也缺少统一 interaction 契约。

本变更把这些能力收敛到一个 Agent Runtime 平台边界内，所有实现最终合并到新建的 `agent-runtime` 分支；`feature-model-pools` 只作为干净基线。

## 目标

- 支持 Prompt 级 queue、steer、cancel 和可恢复 delivery 状态。
- 以不可约执行事实建立版本化 durable journal，并从安全边界恢复。
- 为子代理提供独立 workspace 和可恢复 cleanup 生命周期。
- 把 Goal 从权限模式开关升级为可恢复、可验证的长任务实体。
- 为 Skill、Plugin、MCP 建立 manifest、digest、trust 和 Session version pinning。
- 为 Web、CLI、ACP 统一事件游标和 interaction request/reply。

## 非目标

- 不实现完整 marketplace、Tower 自动合并或 reviewer 编排。
- 不承诺跨进程 exactly-once 或分布式执行 ownership。
- 不把所有模型 token delta 写入 durable journal。
- 不用 trust 替代 Permission Broker，也不让 Goal 绕过显式 deny。

## 关键设计

### 统一身份和事件

Prompt、Goal、Execution、Workspace 和 Capability 使用稳定 ID 关联。实时 RuntimeEvent 继续服务 UI 流式展示，durable journal 只保存不可由其他状态推导的事实。MessageStore 保存模型 canonical history，ExecutionStore 保存当前 claim 快照，journal 保存事实序列，projection 负责对外状态。

### 安全边界

Prompt steer 只在下一次模型请求前或工具安全收敛后生效；工具执行期间不伪造完成结果。Goal completed 必须关联验证证据。Capability trust 只描述来源可信度，实际工具调用仍由 Permission Broker 决定。

### 隔离和恢复

每个子代理拥有独立 workspace identity、路径或 worktree 引用、基线 revision 和 cleanup 状态。journal 使用版本化记录，旧版本可迁移，损坏记录进入 caller-safe recovery 状态，不自动执行不可解释的事实。

### 交付顺序

1. Prompt queue / steer / cancel
2. Durable execution journal
3. 子代理 workspace 隔离
4. Goal object 生命周期
5. Skill / Plugin / MCP manifest + trust
6. Remote event + interaction protocol

每一阶段都在独立 task worktree 中完成测试、审计和提交，再合并回 `agent-runtime`。

## 验收

- `openspec validate agent-runtime-platform --strict` 通过。
- 每个阶段包含 focused tests、相关 package typecheck 和必要 API 文档。
- 公开 Protocol/Server HttpApi 变更后从 `packages/client` 执行 `bun run generate`。
- 最终从仓库根目录执行 `bun run check`，并确认 `feature-model-pools` 工作区和分支历史没有被本变更污染。
