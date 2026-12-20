# 编排计划到 SubAgent Runtime 桥接设计

## 背景

当前 `requirement-orchestration` Plugin 会在 `prompt.received` 阶段分析复杂需求，并把格式化后的委派计划作为临时 system message 注入主模型。主模型仍然需要自行决定是否调用 `subagent`，因此“复杂需求应拆解”只是提示约束，不是 Runtime 保证。

本变更把 Plugin 与 SubAgent 执行解耦：Plugin 只生成经过校验的结构化计划，Runtime 负责校验、持久化、按依赖调度子代理，并复用现有的子代理、worktree、事件和恢复能力。

## 设计

### 责任边界

- Plugin：读取用户请求，生成 `OrchestrationPlan`，不创建 Session、不操作 worktree、不直接执行子任务。
- Core Protocol：定义计划、任务、委派和生命周期结果的稳定类型。
- Application Runtime：验证计划、持久化编排状态，提供 `OrchestrationExecutor`，调用 `NexumSubagentCoordinator`。
- Scheduler：按照 `single`、`parallel-by-domain`、`sequential` 或 `hybrid` 执行 DAG；只调度依赖已满足的委派。
- Workspace Manager：在 Git 项目中为 child 创建独立 worktree；非 Git 项目使用隔离目录。
- 主模型工具：保留 `subagent`/`subagent_fork` 作为人工或临时补充路径，不再是 Plugin 编排的必经路径。

### 数据流

```text
prompt.received
  -> Plugin 分析
  -> typed OrchestrationPlan
  -> Runtime 校验/幂等持久化
  -> Scheduler
  -> subagentCoordinator.spawn/fork
  -> child Session + workspace
  -> 生命周期事件与结果
  -> 父 Session 汇总
```

Plugin 仍可以返回 `runtimeMessages` 供主模型理解计划，但 Runtime 自动执行必须依赖结构化 `orchestrationPlan`，不能从自然语言反解析执行意图。

### 生命周期与恢复

编排使用稳定 `planID`、`delegationID` 和父执行 `executionID` 做幂等。计划至少经历 `proposed`、`validated`、`running`、`waiting`、`completed`、`failed` 或 `cancelled`。每个 delegation 记录 `queued`、`running`、终态和 workspace 状态。

计划提交、子代理启动、结果结算、失败重试和取消都产生可回放事件。Runtime 重启后根据持久化计划和 child store 恢复未完成节点，不重复创建已经有相同幂等键的 child。

### 合并策略

子代理完成不等于代码自动进入主分支。默认先进入 `review-ready`，由 Runtime 校验测试/冲突并等待集成策略；只有明确配置 `auto-integrate` 才允许自动集成。失败或冲突必须保留 child 历史和 workspace，不能静默删除。

## 非目标

- 不让 Plugin 直接依赖或调用 SubAgent Coordinator。
- 不把所有复杂请求强制拆解；短请求和 `shouldDecompose=false` 仍由主 Agent 直接处理。
- 不实现跨进程分布式调度或 exactly-once 执行。
- 不在本变更中重做已有的子代理 UI transcript；UI 只消费新增生命周期状态。

## 验收

1. 复杂请求得到结构化计划后，即使主模型不调用 `subagent`，Runtime 也能创建 child。
2. 计划依赖得到正确的并行/串行执行，重复事件或重启不会重复创建 child。
3. Git 项目 child 使用独立 worktree，非 Git 项目使用独立目录。
4. 子代理终态、失败、取消和 workspace 清理都有可回放生命周期事件。
5. focused tests、包级 tests、`bun run check` 和真实工作台页面验证通过。
