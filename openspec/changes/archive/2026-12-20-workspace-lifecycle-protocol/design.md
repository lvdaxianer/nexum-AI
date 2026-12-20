# Design

## Context

当前 `NexumSubagentWorkspaceManager` 在父目录下创建普通目录，并由 `SubagentCoordinator` 将该目录传给 child Session。它已经提供独立 identity 和幂等 cleanup，但没有区分 Git worktree 与文件系统 workspace，也没有保存任务、集成和审查阶段。

现有 Session、Subagent catalog、事件序列和持久化 Store 必须继续兼容。Core 不能依赖 Protocol、Server 或具体 Git 命令；Provider 只能通过 Core 定义的端口实现。公共 HTTP API 使用实验性命名空间，并沿用现有 SSE 事件关联字段。

## Goals / Non-Goals

**Goals:**

- 用一个 provider-neutral 协议覆盖 Git 和非 Git workspace。
- 持久化 WorkItem、Mission、ExecutionAttempt 和 Workspace 的 identity、状态和关联关系。
- 让 workspace 从 provision 到 integrate、cleanup 都有可恢复生命周期和安全事件。
- 让 Subagent 完成后保留 workspace，显式 integration 成功后再允许 cleanup。
- 用 Todo 端到端测试验证两种 provider 的共同协议、事件顺序、冲突和恢复。

**Non-Goals:**

- 本期不接入 GitHub、Linear、Jira 等外部 API；只定义 provider reference 和 adapter 端口。
- 本期不实现 UI workspace 管理面板。
- 不把 child transcript 或工具原始输出复制到 WorkItem/Workspace 记录。
- 不提供跨仓库、多目录原子合并；一个 ExecutionAttempt 先绑定一个 source workspace 和一个 target。

## Decisions

### 1. Core 定义领域端口，Application 提供本地实现

Core 新增纯类型和状态转换函数，包含 `NexumWorkItem`、`NexumMission`、`NexumExecutionAttempt`、`NexumWorkspace`、Provider reference、生命周期状态和稳定错误码。Core 只依赖 `NexumWorkspaceProvider` 端口：

```text
provision → inspect → complete → integrate → cleanup
```

Application 根据项目目录选择 `git` 或 `filesystem` provider，并负责调用实际文件系统或 Git 命令。这样同一 Coordinator、Store 和事件投影不需要判断后端类型。

选择这个边界而不是让 Git 逻辑直接写入 Coordinator，是为了让非 Git 行为拥有同等协议语义，也避免 Core 依赖 Bun、Git 或操作系统命令。

### 2. Workspace 是执行资源，WorkItem 是业务对象

WorkItem、Mission、Attempt 和 Workspace 使用独立 identity，并通过 ID 关联：

```text
WorkItem 1 ── N Mission 1 ── N Attempt 1 ── 1 Workspace
                                      └── 1 child Session
```

任务完成只改变 Attempt/Mission 的结果状态，不隐含 integration 或 cleanup。这样 review 不通过、冲突、重试和恢复都可以保留原 workspace 与历史 attempt。

### 3. Git provider 使用真实 linked worktree

Git provider 从 target ref 解析 baseline，使用独立 branch 执行 `git worktree add`，并记录 branch、path、baseline revision。integration 前检查 workspace clean、target ref 可验证和 branch lineage；成功后记录 integration revision。cleanup 通过 Git worktree removal 并按归属安全删除新建 branch，禁止静默丢弃未提交内容。

非 Git provider 以 baseline file manifest 和独立目录副本实现同一端口。integration 只应用 child 修改且目标未发生冲突的文件；source 与 target 同时修改同一路径时进入 `conflicted`，不覆盖目标目录。

### 4. Durable state 与事件分工

Store 保存当前 aggregate snapshot 和 recovery metadata；事件只记录不可从 snapshot 安全推导的新事实：状态转换、资源创建、integration result、冲突、失败和 cleanup result。所有事件携带 workItemID、missionID、attemptID、workspaceID，以及现有 request/trace/session correlation。

SSE 读取 durable event stream；恢复流程先读取未终态 aggregate，再按 cleanup/integration 状态执行幂等 recovery，不通过重复启动 Agent 来重建 workspace。

### 5. 默认清理策略是保留后显式清理

child Session completed 后，Coordinator 只持久化安全结果并把 workspace 置为 `awaiting_review`。只有 integration 成功或调用方明确放弃任务后才允许 cleanup。dirty、conflicted、unknown ownership 和 cleanup failure 都保持可观察，重复 cleanup 返回原结果。

### 6. Server 使用实验性 WorkItem/Workspace API

Server 增加实验性操作，用于创建 Todo、读取 WorkItem/Workspace、触发 integration 和 cleanup；SSE 复用同一 lifecycle 事件类型。外部 API 不直接暴露本地异常、命令输出、凭据或 child transcript。若新增或修改公共 HttpApi，完成后从 `packages/client` 运行 `bun run generate`，不能手改生成文件。

## Risks / Trade-offs

- [Risk] 非 Git 目录复制和文件 manifest 对大目录成本较高 → 初期限制在明确 workspace root，跳过 `.nexum` 管理目录，并通过 setup/shared-path 配置避免复制可重建依赖。
- [Risk] Git hook、LFS 或 checkout 中途失败可能留下 branch/worktree → provision 使用可识别的创建记录，失败时只回滚本次明确创建的资源，无法确认归属时保留并发布 recovery failure。
- [Risk] 任务完成后不自动删除会增加磁盘占用 → cleanup status 可查询，后续增加 TTL/资源管理策略，但本期不以 TTL 替代安全清理。
- [Risk] integration 与 target ref 并发变化导致冲突 → 记录 baseline，集成前重新验证 target，冲突时不覆盖且保留原 workspace。
- [Risk] 新协议扩大 Server 公开面 → 使用 experimental capability、稳定错误映射、输入校验和 API 文档 gate；先以 Todo 测试验证再扩展外部 Provider。

## Migration Plan

1. 先增加兼容的新 Core/Protocol 类型与事件，不删除现有 `NexumSubagentWorkspace` 字段。
2. 将现有目录 manager 包装为 filesystem provider，使旧 Subagent 流程先通过统一端口运行。
3. 增加 Git provider 和显式 integration/cleanup，默认只对需要代码修改的任务启用。
4. 将 Subagent catalog 的 workspace 字段扩展为新快照，同时读取旧 `reference: "directory"` 数据。
5. 运行 Todo Git/非 Git 全生命周期测试和现有 Subagent 回归测试。
6. 仅在协议、Server HttpApi 和客户端生成物都验证后启用对应 capability。
