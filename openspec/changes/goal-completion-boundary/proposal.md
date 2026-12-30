# Proposal

## Why

目标模式目前会把没有持久化 Goal 的普通问答也创建为“未验收”的 GoalRun，导致模型已经回答后仍显示“目标未验收，正在继续推进”，甚至重复调用模型。与此同时，运行已经进入完成、失败或无法自动续跑状态时，ChatSurface 仍可能把等待中的任务计时器保持为动态计时，用户看到的耗时与真实终态不一致。

## What Changes

- 区分普通问答、可执行任务和持久化 Goal；普通问答完成直接收敛，不进入自动目标续跑。
- 对已有持久化 Goal，或现有编排计划已经给出验收条件的执行 Prompt，生成可追踪的 GoalRun；没有这些结构化边界时默认停止，不自动循环。
- 保留持久化 Goal、显式成功条件和未完成子任务的严格监督语义。
- 在完成、失败、取消和无法自动续跑的终态冻结任务计时，并保留已计算的最终耗时。
- 增加 Core 与 ChatSurface 回归测试，覆盖意图边界、自动续跑边界和计时器终态。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `goal-mode`: 明确 GoalRun 只在存在可监督的执行目标时持续推进；普通问答完成后不得被误判为未验收目标。
- `task-duration`: 运行不可继续时必须进入计时终态，不能继续显示动态等待耗时。

## Impact

- 影响 `packages/nexum-core` 的 GoalRun admission、终态监督判定和相关测试。
- 影响 `packages/nexum-chat-surface` 的任务计时器状态转换和相关测试。
- 不新增公共 HTTP API，不改变权限模式，不涉及数据库迁移。
