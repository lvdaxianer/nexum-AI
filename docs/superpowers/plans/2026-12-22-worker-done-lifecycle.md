# WorkerDone Orchestration Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将当前已经存在的 Task、Dispatch、settlement 和 parent.resume_required 能力，收敛为明确、可恢复、可幂等的 Task + Dispatch + WorkerDone + Message 生命周期，并保证父 Session 在子任务未完成时不会提前结束。

**Architecture:** 保留现有 NexumOrchestrationExecutor 和 NexumSubagentCoordinator 的职责边界。Executor 负责计划、Task、Dispatch、WorkerDone 验收和父恢复消息；Coordinator 负责 child Session 的实际执行、workspace 隔离和底层 settlement。WorkerDone 先作为 Application/Core 内部稳定协议，不新增远程 HTTP API；父恢复继续通过持久化 outbox 和 runner.continue() 完成。

**Tech Stack:** Bun, TypeScript, @nexum/core, @nexum/application, @nexum/persistence, Bun Test, 现有浏览器控制台。

## 实施状态与收口计划

实现已经落在独立分支 `worker-done-lifecycle`，并准备合并到 `multilingual-docs`。收口顺序固定为：

1. **协议层**：固化 `WorkerDone`、execution epoch、journal fact 和对外类型契约。
2. **Runtime 层**：统一 Task/Dispatch/WorkerDone 结算入口，拒绝 stale callback，重复结算幂等。
3. **恢复层**：结算先落库，再写 `parent.resume_required` outbox；失败保留投递元数据，由恢复流程重试。
4. **Goal mode 层**：当前父回合结束不等于目标完成；只要仍有活动/排队/待恢复子任务，父 Run 保持 waiting/recovering，子任务终态回执会唤醒父继续调度。
5. **工作区层**：子代理 workspace 的创建、隔离、合并和清理保持显式动作；WorkerDone 不隐式合并或删除 workspace。
6. **验收层**：应用稳定性测试覆盖 30×10；浏览器真实控制面板覆盖 1 轮 30/30 自动闭环；浏览器 10 轮重复仍作为后续增强验收，不用单轮成功替代。

当前已通过：受影响 package focused tests、`bun run check`、`bun run verify:docs` 和 `openspec validate durable-orchestration-supervisor`。最后一步是提交本计划与浏览器验收记录，然后将实现分支合并到 `multilingual-docs`。

---

## 当前基线

当前代码已经具备以下能力，不在本计划中重复实现：

- NexumOrchestrationPlan.tasks 已具备依赖、并行性、验收条件和优先级。
- NexumOrchestrationDispatchIdentity 已具备 taskID、dispatchID、attempt 和 executionEpoch。
- 子代理完成后已经通过 settle() 生成结果并排队父恢复。
- NexumOrchestrationOutboxMessage 已具备 parent.resume_required 和 deliveredAt。
- subagentCoordinator.flushSettlements() 已经可以调用父 Session 的 runner.continue()。
- Goal mode 已经在仍有子任务或编排计划时延迟父 Session 的终态。

本计划要补的是协议命名、统一入口、可靠投递、验收状态和可观测测试，不是重写整个 SubAgent Runtime。

## 文件变更地图

- Modify: packages/nexum-core/src/orchestration-plan.ts — 增加稳定的 WorkerDone 输入和生命周期类型。
- Modify: packages/nexum-core/src/index.ts — 增加 orchestration.worker_done journal fact 类型。
- Modify: packages/nexum-persistence/src/execution-journal-store.ts — 允许恢复新的 journal fact。
- Modify: packages/nexum-application/src/orchestration-executor.ts — 增加 WorkerDone 单一结算入口、幂等校验和 outbox 重试。
- Modify: packages/nexum-application/src/index.ts — 保持插件提交计划、父恢复和 Goal mode 的连接。
- Modify: packages/nexum-core/src/subagent.ts — 将底层子代理结果映射到 WorkerDone 所需的稳定字段。
- Modify: packages/nexum-core/test/orchestration-plan.test.ts — 验证 WorkerDone 协议边界。
- Modify: packages/nexum-core/test/execution-journal.test.ts — 验证新的 journal fact 类型。
- Modify: packages/nexum-application/test/orchestration-executor.test.ts — 验证 Dispatch、WorkerDone、Message 和恢复闭环。
- Modify: packages/nexum-core/test/subagent-coordinator.test.ts — 验证 child settlement 和父续跑边界。
- Modify: packages/nexum-application/test/subagent-runtime.integration.test.ts — 验证父 Session 真实 continue() 行为。
- Modify: packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts — 验证需求分析插件生成的计划可被 Runtime 接收。
- Modify: README.md、README.zh-CN.md、README.zh-TW.md、README.ja-JP.md、README.es.md、README.pt-BR.md、README.ko-KR.md — 更新编排生命周期说明。
- Modify: docs/README.md、docs/README.zh-CN.md、docs/README.zh-TW.md、docs/README.ja-JP.md、docs/README.es.md、docs/README.pt-BR.md、docs/README.ko-KR.md — 更新 Runtime、Plugin、WorkerDone 说明。

## Task 1: 固化 WorkerDone 领域协议

**Files:**

- Modify: packages/nexum-core/src/orchestration-plan.ts:95-160
- Modify: packages/nexum-core/src/subagent.ts:151-166
- Modify: packages/nexum-core/src/index.ts:482-501
- Modify: packages/nexum-persistence/src/execution-journal-store.ts:160-178
- Test: packages/nexum-core/test/orchestration-plan.test.ts
- Test: packages/nexum-core/test/execution-journal.test.ts

- [ ] **Step 1: 写 WorkerDone 协议失败测试**

在 orchestration-plan.test.ts 增加以下断言：

~~~ts
expect(validateNexumWorkerDone({
  planID: "plan-1",
  taskID: "task-1",
  delegationID: "delegation-1",
  dispatchID: "dispatch-1",
  executionID: "child-execution-1",
  executionEpoch: 1,
  outcome: "succeeded",
  summary: "测试通过",
  completedAt: new Date().toISOString(),
})).toMatchObject({ taskID: "task-1", dispatchID: "dispatch-1", outcome: "succeeded" })

expect(() => validateNexumWorkerDone({
  planID: "plan-1",
  taskID: "task-1",
  delegationID: "delegation-1",
  dispatchID: "dispatch-1",
  executionID: "child-execution-1",
  executionEpoch: 1,
  outcome: "unknown",
})).toThrow()
~~~

- [ ] **Step 2: 运行失败测试**

Run: bun test test/orchestration-plan.test.ts from packages/nexum-core.

Expected: FAIL because the WorkerDone type and boundary validator do not exist yet.

- [ ] **Step 3: 增加 WorkerDone 类型和边界校验**

在 orchestration-plan.ts 增加：

~~~ts
export type NexumOrchestrationWorkerOutcome = "succeeded" | "failed" | "cancelled"

export interface NexumOrchestrationWorkerDone {
  readonly planID: string
  readonly taskID: string
  readonly delegationID: string
  readonly dispatchID: string
  readonly executionID: string
  readonly executionEpoch: number
  readonly outcome: NexumOrchestrationWorkerOutcome
  readonly summary?: string
  readonly evidence?: readonly NexumOrchestrationEvidence[]
  readonly failureCode?: string
  readonly completedAt: string
}
~~~

增加 validateNexumWorkerDone(input: unknown)，在边界一次性校验所有 ID、executionEpoch、outcome 和时间字段。不要在 Executor 内重复做对象形状检查。

- [ ] **Step 4: 增加 WorkerDone journal fact**

在 NexumExecutionJournalFactType 增加 orchestration.worker_done，并在文件 journal 的类型判定函数中加入相同字面量。journal 数据必须包含 planID、taskID、delegationID、dispatchID、executionID、executionEpoch 和 outcome。

- [ ] **Step 5: 运行通过测试**

Run: bun test test/orchestration-plan.test.ts test/execution-journal.test.ts from packages/nexum-core.

Expected: PASS，非法 outcome、缺失 ID、非法 epoch 都在边界被拒绝。

- [ ] **Step 6: 提交**

~~~bash
git add packages/nexum-core/src/orchestration-plan.ts packages/nexum-core/src/subagent.ts packages/nexum-core/src/index.ts packages/nexum-persistence/src/execution-journal-store.ts packages/nexum-core/test/orchestration-plan.test.ts packages/nexum-core/test/execution-journal.test.ts
git commit -m "feat(core): define worker done lifecycle contract"
~~~

## Task 2: 让 Executor 只有一个 WorkerDone 结算入口

**Files:**

- Modify: packages/nexum-application/src/orchestration-executor.ts:64-75, 399-565
- Modify: packages/nexum-core/src/orchestration-plan.ts:131-160
- Test: packages/nexum-application/test/orchestration-executor.test.ts

- [ ] **Step 1: 写 WorkerDone 结算失败测试**

在 orchestration-executor.test.ts 增加四个场景：

~~~ts
test("accepts worker done only for the active dispatch", async () => {
  // submit plan, capture dispatch ID, report matching WorkerDone, assert completed
})

test("rejects a stale worker done without changing the current dispatch", async () => {
  // report an old executionEpoch, assert stale_dispatch_result and running state remains unchanged
})

test("replaying the same worker done is idempotent", async () => {
  // report the same dispatch twice, assert one journal fact and one parent resume message
})

test("failed and cancelled worker done still settle the parent task", async () => {
  // report failed/cancelled outcomes, assert delegation terminal state and failureCode
})
~~~

- [ ] **Step 2: 运行失败测试**

Run: bun test test/orchestration-executor.test.ts from packages/nexum-application.

Expected: FAIL because Executor 目前只有内部 settle()，没有稳定的 WorkerDone 结算入口。

- [ ] **Step 3: 增加 Executor 的 reportWorkerDone 入口**

在 NexumOrchestrationExecutor 增加：

~~~ts
readonly reportWorkerDone: (input: NexumOrchestrationWorkerDone) => Promise<NexumOrchestrationExecution>
~~~

实现顺序固定为：

1. 根据 planID 读取持久化 execution。
2. 根据 delegationID 找到当前 Dispatch。
3. 校验 dispatchID、taskID、executionID 和 executionEpoch。
4. 相同 Dispatch 的重复 WorkerDone 直接返回当前快照，不重复推进状态。
5. 新 WorkerDone 先记录 orchestration.worker_done journal fact。
6. 更新 dispatchState 为 reported，执行验收条件校验。
7. 验收通过则进入 settled/completed；验收失败则进入 lost/failed 并保留 failureCode。
8. 持久化 execution，排入父恢复 outbox，并调用 schedule(record)。

- [ ] **Step 4: 让现有 settle() 只负责适配**

将 NexumSubagentResult 转换为 NexumOrchestrationWorkerDone 后调用 reportWorkerDone。禁止 settle() 和 settleFailure() 各自维护一套状态推进逻辑。

映射规则：

~~~text
completed -> succeeded
failed    -> failed
cancelled -> cancelled
inactive  -> failed，并保留 failureCode
~~~

- [ ] **Step 5: 运行通过测试**

Run: bun test test/orchestration-executor.test.ts from packages/nexum-application.

Expected: PASS，重复回执只产生一个结算事实和一个恢复消息，旧 Dispatch 不能覆盖新 Dispatch。

- [ ] **Step 6: 提交**

~~~bash
git add packages/nexum-application/src/orchestration-executor.ts packages/nexum-core/src/orchestration-plan.ts packages/nexum-application/test/orchestration-executor.test.ts
git commit -m "feat(application): unify worker done settlement"
~~~

## Task 3: 加固 Message Outbox 和父 Agent 唤醒

**Files:**

- Modify: packages/nexum-core/src/orchestration-plan.ts:119-129, 147-161
- Modify: packages/nexum-application/src/orchestration-executor.ts:577-610, 613-715
- Modify: packages/nexum-application/src/index.ts:575-585, 722-735, 767-777
- Test: packages/nexum-application/test/orchestration-executor.test.ts
- Test: packages/nexum-core/test/subagent-coordinator.test.ts

- [ ] **Step 1: 写父唤醒失败测试**

覆盖以下行为：

~~~ts
test("keeps parent resume message pending when continue fails", async () => {
  // onParentResumeRequired throws once; assert outbox has no deliveredAt and error metadata
})

test("recovery retries an undelivered parent resume message", async () => {
  // recover executor; assert continue is called once after the retry succeeds
})

test("does not wake a parent while its current run is still consuming tools", async () => {
  // parent running -> settlement remains pending -> safe boundary -> exactly one continue
})

test("goal mode remains active until all WorkerDone messages are settled", async () => {
  // parent model call completes while a child is active; assert session is not terminal
})
~~~

- [ ] **Step 2: 运行失败测试**

Run: bun test test/orchestration-executor.test.ts from packages/nexum-application, and bun test test/subagent-coordinator.test.ts from packages/nexum-core.

Expected: 新增的失败重试字段和安全边界断言先失败。

- [ ] **Step 3: 为 Outbox 增加可恢复投递元数据**

在 NexumOrchestrationOutboxMessage 增加：

~~~ts
readonly deliveryAttempts?: number
readonly lastAttemptAt?: string
readonly lastDeliveryError?: string
~~~

flushParentResumeOutbox() 每次投递前递增 attempt；成功后写入 deliveredAt；失败后保留消息和错误元数据，不删除、不标记完成。

- [ ] **Step 4: 固化单次唤醒规则**

保持以下规则：

- messageID = planID + delegationID + dispatchID + ":resume"，重复回执不会生成重复 Message。
- 父 Session running 时只保留 pending，不直接插入新的父消息。
- 到达安全边界后由 flushSettlements() 触发一次 runner.continue()。
- session_busy 只允许由现有 continuation retry 机制重试，不创建第二个父执行。
- 父 Session 被取消、关闭或非 Goal 失败后，不再唤醒，但必须保留未投递消息用于诊断。

- [ ] **Step 5: 运行通过测试**

Run: bun test test/orchestration-executor.test.ts from packages/nexum-application, and bun test test/subagent-coordinator.test.ts from packages/nexum-core.

Expected: PASS，父恢复最多一个有效 continuation，异常退出后可以从 outbox 重试。

- [ ] **Step 6: 提交**

~~~bash
git add packages/nexum-core/src/orchestration-plan.ts packages/nexum-application/src/orchestration-executor.ts packages/nexum-application/src/index.ts packages/nexum-application/test/orchestration-executor.test.ts packages/nexum-core/test/subagent-coordinator.test.ts
git commit -m "fix(runtime): make parent resume outbox recoverable"
~~~

## Task 4: 对齐 Plugin 到 Runtime 的计划边界

**Files:**

- Modify: packages/nexum-builtin-plugins/src/requirement-orchestration/index.ts
- Modify: packages/nexum-builtin-plugins/src/requirement-orchestration/schema.ts
- Modify: packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts
- Modify: packages/nexum-application/src/index.ts:586-607

- [ ] **Step 1: 写插件计划契约测试**

验证插件输出：

- 每个 Task 都有唯一 ID。
- 每个 Delegation 至少覆盖一个 Task。
- dependsOn 只引用已存在的 Task 或 Delegation。
- 每个 Delegation 有 acceptanceCriteria。
- 30 个 Task 的计划可以通过 Core validator。
- 插件不会直接启动子代理，也不会直接调用 runner.continue()。

- [ ] **Step 2: 运行失败测试**

Run: bun test test/requirement-orchestration.test.ts from packages/nexum-builtin-plugins.

Expected: 新增的 30-task coverage 和 acceptance contract 测试先失败。

- [ ] **Step 3: 收紧 Plugin 到 Runtime 边界**

保持插件只输出 NexumOrchestrationPlan。由 index.ts 的 loopHooks 完成：

~~~text
plugin result -> validate plan -> orchestrationExecutor.submit(plan)
~~~

插件不得把 worktree、worker_done 或 continue 当作自然语言要求塞给模型来代替协议字段。

- [ ] **Step 4: 运行通过测试并提交**

Run: bun test test/requirement-orchestration.test.ts from packages/nexum-builtin-plugins.

~~~bash
git add packages/nexum-builtin-plugins/src/requirement-orchestration packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts packages/nexum-application/src/index.ts
git commit -m "feat(plugin): enforce orchestration plan contract"
~~~

## Task 5: 验证 Worktree 生命周期和交付边界

**Files:**

- Modify: packages/nexum-application/test/orchestration-executor.test.ts
- Modify: packages/nexum-application/test/subagent-workspace.test.ts
- Modify: packages/nexum-application/test/workspace-lifecycle.test.ts
- Modify: packages/nexum-core/test/subagent-workspace.test.ts

- [ ] **Step 1: 写生命周期测试**

验证每个 Dispatch 遵循：

~~~text
created -> running -> WorkerDone(reported) -> verifying -> settled -> integrated/cleaned
~~~

具体断言：

- worktreePolicy: isolated 创建独立目录和分支。
- 子 Agent 未完成时不能 integrateWorkspace。
- WorkerDone 成功后可以进入 review 状态，但不会自动合并到父分支。
- 明确调用 integrate 后才合并 workspace。
- cleanup 是幂等的，重复 cleanup 不删除其他任务的目录。
- WorkerDone 失败时保留 workspace 和证据，直到显式 cleanup。

- [ ] **Step 2: 运行失败测试**

Run: bun test test/orchestration-executor.test.ts test/subagent-workspace.test.ts test/workspace-lifecycle.test.ts from packages/nexum-application.

Expected: 先暴露当前 workspace 状态与 WorkerDone 状态之间缺少的断言。

- [ ] **Step 3: 只补齐状态连接，不自动合并**

将 workerDone 的 evidence 和 workspace 引用写入 delegation snapshot；保持 integrateWorkspace() 为显式操作，不在 WorkerDone 成功时自动 merge。

- [ ] **Step 4: 运行通过测试并提交**

~~~bash
git add packages/nexum-application/test/orchestration-executor.test.ts packages/nexum-application/test/subagent-workspace.test.ts packages/nexum-application/test/workspace-lifecycle.test.ts packages/nexum-core/test/subagent-workspace.test.ts
git commit -m "test(workspace): verify worker delivery lifecycle"
~~~

## Task 6: 增加 30 Task 的 Runtime 稳定性测试

**Files:**

- Create: packages/nexum-application/test/worker-done-stability.test.ts
- Modify: packages/nexum-application/test/orchestration-executor.test.ts

- [ ] **Step 1: 创建确定性的 30-task 测试夹具**

测试夹具必须创建 30 个真实 NexumOrchestrationTask、30 个 Delegation，并让 Coordinator 使用内存 store。每个 child 返回带有自己的 taskID、dispatchID 和 executionEpoch 的结果，不调用真实模型，不等待权限，不修改文件。

- [ ] **Step 2: 写并发和顺序断言**

每轮断言：

- 30 个 Task 最终都有 terminal state。
- 30 个 Task ID 恰好各出现一次。
- 不存在 stale Dispatch 覆盖新 Dispatch。
- 并发运行数不超过配置上限 8。
- 每个成功 child 只产生一条 WorkerDone journal fact。
- 父恢复消息全部 deliveredAt。
- 父 continuation 数量等于实际需要恢复的批次，而不是 child 数量。

- [ ] **Step 3: 运行 10 轮稳定性测试**

Run: bun test test/worker-done-stability.test.ts from packages/nexum-application.

Expected: 10 轮 × 30 Task = 300 个 Task 全部完成，失败数为 0，重复 ID 为 0，未投递 outbox 为 0。

- [ ] **Step 4: 提交**

~~~bash
git add packages/nexum-application/test/worker-done-stability.test.ts packages/nexum-application/test/orchestration-executor.test.ts
git commit -m "test(application): cover thirty-task worker done stability"
~~~

## Task 7: 更新多语言文档

**Files:**

- Modify: README.md
- Modify: README.zh-CN.md
- Modify: README.zh-TW.md
- Modify: README.ja-JP.md
- Modify: README.es.md
- Modify: README.pt-BR.md
- Modify: README.ko-KR.md
- Modify: docs/README.md
- Modify: docs/README.zh-CN.md
- Modify: docs/README.zh-TW.md
- Modify: docs/README.ja-JP.md
- Modify: docs/README.es.md
- Modify: docs/README.pt-BR.md
- Modify: docs/README.ko-KR.md

- [ ] **Step 1: 先更新英文主文档**

增加统一章节，明确说明：

~~~text
Task -> Dispatch -> WorkerDone -> Message -> Parent Resume
~~~

同时说明：

- Plugin 只负责分析需求并输出结构化计划。
- Runtime 负责启动 SubAgent、保存 Dispatch、验收 WorkerDone。
- WorkerDone 不等于父任务完成，父 Agent 会被恢复并继续工作。
- Goal mode 只有在整个目标收敛后才结束。
- worktree 默认隔离，合并和清理是显式生命周期操作。

- [ ] **Step 2: 同步各语言文档**

每个语言版本只翻译同一协议含义，不引入不同的状态名。保留代码字段名 Task、Dispatch、WorkerDone、Message、parent.resume_required、runner.continue()。

- [ ] **Step 3: 验证文档一致性**

Run: bun run verify:docs from repository root.

Expected: 所有主 README 和 docs README 的编排生命周期章节存在，字段名和状态表一致。

- [ ] **Step 4: 提交**

~~~bash
git add README*.md docs/README*.md
git commit -m "docs: explain worker done orchestration lifecycle"
~~~

## Task 8: 运行全量验证并进行控制浏览器测试

**Files:**

- No production file changes unless a failing test identifies a concrete defect.
- Evidence: test output, browser screenshots, and final branch status.

- [ ] **Step 1: 运行受影响包测试**

Run these commands from the specified package directories:

~~~bash
cd packages/nexum-core && bun test
cd ../nexum-application && bun test
cd ../nexum-builtin-plugins && bun test
cd ../nexum-persistence && bun test
~~~

Expected: all tests pass.

- [ ] **Step 2: 运行完整检查**

Run from repository root:

~~~bash
bun run check
~~~

Expected: lint 和 typecheck 全部通过。不要从仓库根目录运行测试命令。

- [ ] **Step 3: 启动开发服务**

Run the existing local development surface:

~~~bash
bun run dev:server
~~~

保持当前本地前端/浏览器控制台连接到该开发服务，不在浏览器测试中切换到另一个 branch 或另一个工作目录。

- [ ] **Step 4: 进行 10 轮控制浏览器测试**

每轮使用一个新 Session，开启 Goal mode，提交一个会生成 30 个可独立执行子任务的真实复杂需求。测试输入不能写 worktree、subagent、Task、Dispatch 或 WorkerDone 等实现关键词；只描述最终目标和验收条件，让 Plugin/Runtime 自己完成分析和拆解。

每轮在浏览器中确认：

1. 父 Session 没有在第一批完成后显示整体完成。
2. 子任务持续补位直到全部 30 个任务进入终态。
3. 父 Agent 在子任务结算后自动恢复，不需要再次发送用户消息。
4. 页面没有永久的“思考中”、卡死或取消后仍显示运行中。
5. 最终结果包含 30 个不同任务的完成/失败结算和证据。

记录每轮的 planID、30 个 taskID、每个 dispatchID、父恢复次数、失败数、重复数和未完成数。

- [ ] **Step 5: 验证浏览器测试结果**

验收标准：

~~~text
rounds = 10
expectedTasks = 300
uniqueCompletedTaskIDs = 300
duplicateTaskIDs = 0
undeliveredResumeMessages = 0
inflightChildren = 0
orphanedWorktrees = 0
~~~

任何一轮出现父 Session 提前完成、恢复消息未投递、子任务永久 running 或取消后无法收敛，都不能标记完成，必须先回到对应的 Task 修复。

- [ ] **Step 6: 最终分支交付**

所有实现提交在独立工作分支完成并验证后，再合并到 multilingual-docs。合并前确认：

~~~bash
git status --short
git log --oneline --decorate -12
git diff multilingual-docs...HEAD --stat
~~~

Expected: 工作区干净，变更只包含本计划范围，multilingual-docs 包含完整实现、测试和多语言文档。

## 完成判定

本计划完成必须同时满足：

- WorkerDone 有稳定类型、唯一结算入口和 journal 事实。
- Dispatch 结果按 ID、epoch 和 attempt 校验，旧结果不能覆盖新结果。
- 父恢复消息可持久化、可重试、幂等投递。
- Goal mode 在所有 Task 收敛前不会提前结束。
- worktree 不自动合并，只有显式 integrate 才进入父工作区。
- 30 Task × 10 轮控制浏览器测试全部闭环。
- 全量 bun run check 通过。
- 多语言文档对齐同一套状态和协议命名。
