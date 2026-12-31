# orchestration-runtime Specification

## Purpose
TBD - created by archiving change orchestration-runtime-bridge. Update Purpose after archive.

## Requirements

### Requirement: Plugin MUST hand off a typed orchestration plan

The Loop Hook protocol MUST allow a trusted Plugin to return a validated `OrchestrationPlan` in addition to explanatory runtime messages. Runtime execution MUST NOT parse delegation instructions back out of natural-language messages.

#### Scenario: Complex request produces an executable plan

- **WHEN** a trusted requirement-orchestration Plugin analyzes a request with independent domains
- **THEN** its hook result contains a plan with a stable plan ID, strategy, tasks, delegations, deliverables and acceptance criteria
- **AND** the runtime message MAY explain the same plan to the main model without being the execution source

#### Scenario: Simple request does not create a plan

- **WHEN** the Plugin returns `shouldDecompose=false`
- **THEN** the hook result contains no executable delegation plan
- **AND** the main Session remains eligible for direct execution

### Requirement: Runtime MUST validate the plan before execution

The Runtime MUST reject plans with duplicate IDs, missing task references, missing delegation dependencies, cycles, unsupported strategies, empty delegations or invalid parent execution identity before creating a child Session.

#### Scenario: Invalid dependency graph

- **WHEN** a plan contains a delegation dependency that does not exist or creates a cycle
- **THEN** Runtime returns a stable validation failure
- **AND** no child Session or workspace is created

### Requirement: SubAgent execution MUST be independent of model tool choice

Once a valid plan is accepted by the configured orchestration policy, Runtime MUST dispatch eligible delegations through the existing SubAgent Coordinator even if the main model does not call `subagent` or `subagent_fork`.

#### Scenario: Automatic dispatch from a valid plan

- **WHEN** a plan is accepted and a root delegation has no unfinished dependency
- **THEN** Runtime creates the child through the coordinator with an idempotency key
- **AND** the child receives its mission, scope, deliverables and acceptance criteria

### Requirement: Plan execution MUST be recoverable and observable

Runtime MUST persist plan and delegation lifecycle transitions and MUST resume unfinished delegations after restart without creating duplicates for an already accepted idempotency key.

#### Scenario: Restart after child creation

- **WHEN** Runtime restarts after a delegation is accepted but before its terminal result is recorded
- **THEN** recovery restores the plan and observes the existing child
- **AND** recovery does not create a second child for the same delegation

### Requirement: Workspaces MUST remain isolated and integration MUST be explicit

Git projects MUST create a dedicated worktree for each child delegation; non-Git projects MUST use an isolated directory. Child completion MUST enter a reviewable integration state and MUST NOT silently merge into the parent branch.

#### Scenario: Git child completes with code changes

- **WHEN** a child delegation completes in a Git project
- **THEN** its worktree and branch identity remain available for review
- **AND** integration is represented by an explicit lifecycle action or policy decision

### Requirement: Runtime SHALL project task-level orchestration progress

Runtime SHALL 将已接受编排计划中的任务、依赖、委派状态和恢复结果聚合为稳定的任务级公开投影；该投影 SHALL 与现有编排执行持久化状态使用同一计划身份。

#### Scenario: Plan has parallel delegations

- **WHEN** 一个计划包含多个可并行委派且其中只有部分委派已经开始
- **THEN** 任务投影分别反映 queued 和 running 状态
- **AND** 聚合计数不会把尚未开始的任务计入完成或运行中

#### Scenario: Parent run settles while children remain active

- **WHEN** 父 Session 的 Run 已结算但编排子任务仍未完成
- **THEN** 任务投影继续保留未完成任务和当前编排状态
- **AND** 不把计划误报为 completed

### Requirement: Runtime SHALL publish task progress changes on the parent Session stream

Runtime SHALL 在任务状态或当前活动发生可见变化时向父 Session 的事件流发布带稳定计划 ID、任务 ID、执行关联和序号的结构化进度事件；编排 Journal 仍保留用于审计的生命周期事实。

#### Scenario: Task starts execution

- **WHEN** 一个满足依赖的任务开始委派或执行
- **THEN** 父 Session 事件流发布该任务的 running 进度
- **AND** 事件包含任务 ID 与当前执行关联，不要求客户端订阅子 Session 才能更新列表

#### Scenario: Task reaches a terminal state

- **WHEN** 任务完成、失败、阻塞或取消
- **THEN** 父 Session 事件流发布对应终态和安全摘要
- **AND** 同一个任务的重复终态不会使聚合计数重复增加
