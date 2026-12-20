# Proposal

## Why

当前 Subagent workspace 只创建普通目录，无法表达 Git worktree、非 Git 文件系统、任务完成、代码集成和清理之间的完整关系。随着多个 Agent 并行修改代码，系统需要一个与实现后端无关的生命周期协议，使任务状态、workspace 状态和响应事件能够在重启、冲突和失败后继续恢复。

## What Changes

- 引入 provider-neutral 的 WorkItem、Mission、ExecutionAttempt 和 Workspace 领域契约。
- 用同一套 Workspace Provider 协议承载 Git worktree 与非 Git filesystem workspace；具体创建、检查、集成和清理动作由 Provider 实现。
- 为 WorkItem、Mission 和 Workspace 定义可恢复的生命周期状态、稳定错误码、幂等操作和响应事件。
- 将 Subagent Coordinator 从“创建目录并在终态清理”调整为“创建 workspace、保留待审查现场、显式集成后清理”。
- 增加内置 `todo` WorkItem 作为后端端到端测试案例，覆盖 Git 与非 Git 两种 workspace 实现。
- 为 Git workspace 增加独立 branch、base revision、commit、integration 和安全 cleanup 语义；非 Git workspace 使用文件快照和文件级集成语义。
- 为 Server/Protocol 暴露 workspace 与 work item 的生命周期查询、控制操作和 SSE 响应事件。

## Capabilities

### New Capabilities

- `workspace-lifecycle`: 统一 Git 与非 Git workspace 的创建、执行、集成、冲突恢复和清理生命周期。
- `work-item-lifecycle`: 抽象 Todo/Issue、Mission 和 ExecutionAttempt，并提供可恢复的任务状态流转。

### Modified Capabilities

- `subagent-runtime`: 子代理使用统一 workspace identity，并在任务完成后保留 workspace，直到显式集成或清理。
- `execution-traceability`: workspace、work item、mission 和 attempt 标识加入执行事件的安全关联上下文。

## Impact

- 影响 `packages/nexum-core`、`packages/nexum-protocol`、`packages/nexum-application`、`packages/nexum-persistence` 和 `packages/nexum-server`。
- 增加 Git 命令执行、文件快照/复制、集成冲突检测和可恢复清理逻辑。
- 增加实验性 WorkItem/Workspace HTTP API 和 SSE 事件；如修改公共 Server HttpApi，需从 `packages/client` 运行 `bun run generate`。
- 不在本期接入 GitHub、Linear 或 Jira 的外部 API；外部引用通过 Provider Adapter 扩展点保留。
