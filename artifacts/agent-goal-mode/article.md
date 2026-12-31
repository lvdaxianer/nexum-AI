# Agent 说“做完了”，我一查 diff 是空的：目标模式到底在拦什么？

![封面](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/cover.png)  
*Nexum 目标模式：把完成权从模型手里收回来。*

> 说明：以下人物“小林”、对话与排查时间线为合成示意；文中所有源码、接口、测试断言、Git 提交记录与命令输出均来自 Nexum 仓库真实内容。

小林是个接外包单的全栈开发，周五下午六点要给客户演示工单系统的 CSV 导出修复——演示不过，八千块尾款继续押在客户手里。他的老习惯是往 Prompt 末尾叠狠话：“不完成绝不停止”“不要用借口敷衍我”，看到模型语气笃定、总结工整就敢去泡咖啡。

他的盲区在于，把模型在语言上的完成承诺当成了运行系统里的完成状态。晚上九点半，他开着 `goalMode: true` 把活丢进 Nexum。半小时后模型回复：“导出功能已修复，测试已全部通过。”小林敲下 `git diff --stat`，终端一片空白；再追问，模型给了份计划，末尾认真补了一句：

`计划如下，需要我开始执行吗？`

![它又问我能不能开始](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/01-meme-start.png)  
*小林盯着这句话看了十秒：我明明开了目标模式，它怎么还在问我能不能开始？*

离演示只剩不到一天，他放弃加狠话，决定把目标模式的源码拆开：让 Agent 不完成目标不罢休，到底靠什么？

## 1. 狠话确实进了系统提示词，但它只是软约束

`packages/nexum-core/src/prompts/goal-mode.txt` 会在 `index.ts` 作为 `runtime:goal-mode` 系统消息注入。里面写得很硬：

```text
- 把用户的原始目标视为当前 Session 的持续执行目标，不要把一次模型回复、计划、阶段总结或部分结果当作目标完成。
- 不要在完成一个阶段、输出计划、输出阶段总结或执行一次工具后停下来等待用户说“继续”；只要 Runtime 仍为可运行状态，就自行发起下一步模型调用和工具调用。
- 目标模式已经获得执行授权；计划生成后必须直接执行第一个可执行步骤，不得输出“是否开始”或“是否继续”后停住。
- 不要用普通文本向用户提出确认问题来结束本轮；需要输入时必须通过结构化 Question 表达，让 Runtime 按目标模式策略处理。
```

但提示词管的是模型倾向，不是运行时门禁。`goal-supervisor-runtime.test.ts:76` 就复现了上面那一幕：假模型第一轮只输出“计划如下，需要我开始执行吗？”然后直接 `yield { type: "completed" }`。测试断言系统后来自己又发起了第二轮调用，并注入了继续提示：

```ts
expect(prompts.length).toBeGreaterThanOrEqual(2)
expect(prompts[1]?.messages).toContainEqual(expect.objectContaining({
  sourceID: "runtime:continuation-hint",
  content: expect.stringContaining("不要等待再次确认"),
}))
```

![Prompt 自律与运行时钩子的区别](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/10-prompt-vs-gate.png)  
*这张对比正好回答开头的疑问：计划后停下来不该由用户负责叫醒，而是运行时的职责。*

小林看到系统能把停下来的模型拽回来，马上冒出下一个猜想：那只要开着目标模式，随便一句问题岂不是都会死磕到底？他顺着准入代码一查，发现真相刚好相反。

## 2. 开着 goalMode，不代表每句话都该死磕

在 `admitNexumGoalRun`（`nexum-core/src/index.ts`）里，创建 GoalRun 只看两类信号：`goalStore` 里有 `created`、`active` 或 `paused` 状态的持久化 Goal；或者 `prompt.received` Hook 返回了带非空验收条件的 `orchestrationPlan`（同在 `index.ts`）。后者可由内置需求编排插件提供，但需显式配置 `automaticLoopPluginIDs: ["requirement-orchestration"]`。

`git log` 里还有一条真实修复：`53a54c98 fix(core): stop goal mode from looping on plain answers`。在这之前，哪怕没有显式 Goal，代码也会拿空 criteria 建 GoalRun。修复加上了早退，并在终态钩子里补了短路：

```ts
// Goal mode alone is an execution policy. Without a persistent Goal,
// frozen criteria, or pending orchestration there is no acceptance
// boundary to supervise, so a plain answer may complete normally.
if (!goalBefore && goalRun.criteria.length === 0 && !pendingOrchestration) return false
```

所以现在测试里问“服务启动了吗？前端访问地址是多少？”，只调 1 次模型就正常 `completed`，journal 里没有任何 `goal.*` 记录。

![普通问答与受监督目标的准入区别](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/02-scope-compare.png)  
*分界线很清楚：有没有外部验收边界，决定了一轮回答是“正常交付答案”还是“被扣下的检查点”。*

小林顺手把三个容易混淆的概念分清了：

| 概念 | 存放位置 | 作用 |
| --- | --- | --- |
| `goalMode` | Session 布尔字段，默认 `false` | 执行策略：自动放行权限、自动答 Question、注入提示契约 |
| `Goal` | `goalStore`（内存或 `goals.json`） | 业务目标：objective、successCriteria、生命周期与验收摘要 |
| `GoalRun` | Journal 中 `goal.*` 事实回放 | 一次受监督运行：冻结目标、criteria、证据、决策与无进展计数 |

GoalRun 的 `objective` 原样取受理时的 `prompt.text`，不会被模型总结改写。`goal-admission.test.ts` 还验证了：原目标处于 `active` 或 `needs_attention` 时，后续再发“补充说明”会复用同一个 GoalRun，不另起炉灶。

可即便该监督的目标被准确识别出来，跑十分钟任务只要弹一次权限框或反问框等人点，连续性还是断了。小林接着查交互层，结果吓了一跳。

## 3. 全局架构全景：四个平面、三本账与三条状态线

把前面拆开的零件拼回去，目标模式其实横跨四个平面：接入传输、Application 组合、Core 运行裁决，以及底层持久化账本；业务验收器则站在边界外，由宿主注入实现。

![Nexum 目标模式全局架构](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@1c9ffec95f75481d8e0641bb85a4bb8022c48eeb/artifacts/agent-goal-mode/goal-mode-architecture.png)  
*全局先看四个平面：接入传输、Application 组合、Core 裁决与恢复、持久化账本；业务 goalVerifier 在边界外。*

很多同学容易把 Session、Goal、GoalRun 混成一个东西，实际上它们各走各的状态机，只在特定边界交汇：

![三条状态线对照](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@107c69643d58ac60469ba549ae37d22271f35e68/artifacts/agent-goal-mode/14-three-states.png)  
*三条状态线分别由 Coding Loop、Goal 控制面与 `GoalStore`、以及 journal 末条决策事实驱动，别串台了。*

外部入口分两套、共享同一个 Session 容器，速览如下：

```text
开关   PUT  /api/nexum/session/:id/goal-mode（setGoalMode）→ 改 goalMode 并结算挂起权限/Question
Goal   /api/experimental/nexum/session/:id/goals...         → CRUD、pause/resume/replace/cancel/verify
执行   session.prompt / continue（mode: continue|recovery）→ 准入 Coding Loop、写 goal.started
观察   /api/nexum/session/:id/state + SSE events + journal → 读 goals 快照、goalVerified 与 goal.decision
```

顺着这张全图还能看出两个纯看局部函数容易漏掉的架构接缝。小林为了验证其中一条，临时写了个探针脚本：在 journal 里种一个 `active` 的 GoalRun（带 criteria），但不往 `goalStore` 放显式 Goal，然后模拟子任务结算路径调用 `loop.continueStart(sessionID, { goalSupervisor: false, continuationHint })`——`subagent-runtime.ts` 给 `runner.continue` 正是这么传的。真实输出是：

```json
{
  "accepted": true,
  "resultStatus": "completed",
  "verifyCalls": 0,
  "goalDecisions": [],
  "completedEvents": [null],
  "finalSession": "completed"
}
```

`verifyCalls: 0`、`goalDecisions: []`、不带 `goalVerified` 的 `session.completed`——这说明被结算唤醒的这一轮会绕过 Supervisor 分支：有持久化 Goal 时它会走 fallback `verifyNexumGoalTerminal` 再视结果 defer，但没有持久化 Goal（只有编排 criteria 的 GoalRun）且子任务已不 pending 时，这一跳可以直接结束 Session，而 journal 里的 GoalRun 仍停在 `active`。好消息是它不会伪造 `goalVerified: true`（UI 只会显示普通 `completed`），坏消息是自动推进链可能断在这里。

![存储覆盖与唤醒接缝速查](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@b41f0bf86f6aed34a1c7236b595a2269b512882d/artifacts/agent-goal-mode/15-storage-wake-seams.png)  
*左半边账本各存各的命，右半边唤醒可能抄近道——这两张表放在一起，就能解释为什么全局架构不能只看主干箭头。*

另一个接缝在存储组合层：`createFilePersistence` 和内存组合都会提供 `goalStore`（文件模式落 `goals.json`），但 SQLite 和 PostgreSQL 的 persistence 组合只注入了 `executionJournal`，没注入 `goalStore`。`createEmbeddedRuntime` 里写的是 `options.goalStore ?? persistence.goalStore ?? createInMemoryGoalStore()`——也就是说，你用 SQLite/PG 持久化却不显式传 `goalStore` 时，`goal.*` 运行事实能跨重启保留，Goal 业务对象本身却留在内存里。要把这套架构接进生产，先检查这三本账是不是都落到了你想要的存储里。

## 4. 不等人只是表面：自动放行的权限尺度比提示词大得多

结构化 Question 在 `packages/nexum-application/src/context.ts:28` 处理：开着目标模式时不进 pending，直接调下面的函数自动回答：

```ts
function createGoalQuestionResult(request: NexumQuestionRequest): ToolResult {
  return createQuestionResult(request.id, request.questions.map((question) => {
    const recommended = question.options.filter((option) => option.description.includes("推荐") || option.label.includes("推荐"))
    if (question.multiple) return (recommended.length > 0 ? recommended : question.options.slice(0, 1)).map((option) => option.label)
    const selected = recommended[0] ?? question.options[0]
    return selected ? [selected.label] : []
  }))
}
```

注意：它是在文本里找“推荐”子串，不是读布尔字段。单选选第一个推荐项、没有就选第一项；多选选所有推荐项、没有也只选第一项。半路开启目标模式时，`application/src/index.ts:537` 包装的 `setGoalMode` 还会调用 `activateGoalMode`，把已挂起的 Question 按此规则答掉，并把挂起的权限按 `allow_once` 结算。

轮到权限时，小林以为 `deny` 总能兜住底线，结果 `packages/nexum-core/src/permission.ts:105` 排在策略求值之前：

```ts
async evaluate(request: ToolRequest): Promise<PermissionEffect> {
  if (await options.isGoalMode?.(request.sessionID)) return "allow"
  const decision = evaluateNexumPermissionPolicy(request, await policy.list())
  if (decision.effect === "deny") return "deny"
```

![权限边界文档说法与代码现实](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/03-boundary-truth.png)  
*真正拦得住的硬边界在 Broker 之外：Plan 模式在权限评估前执行 `restrictPlanToolRequest`（位于权限评估之前），命中就返回 `plan_mode_restricted`；操作系统、Host 或 Sandbox 的硬限制也不由内部 Broker 放行。*

`isGoalMode` 为真就返回 `allow`，显式 `deny` 和 `requiresExplicitConsent` 都不看。`permission.test.ts:245` 的测试名就叫 `goal mode overrides an explicit deny policy`；主规格 `goal-mode` 里更有个魔幻场景：标题叫 `Explicit deny remains effective`，断言却是 `deny` 返回 `allow`。提示词第 13 条的说法跟这行代码对不上。

小林不再看提示词，直接搜 `session.completed` 的发布点：到底谁有权对模型说“不算”？

## 5. 破案点：模型喊 completed 的地方，发不出 session.completed

`index.ts` 里三处正常完成发布点（行 2221、2234、2550）前都有同一行：

```ts
if (await beforeTerminal("completed")) return deferCompletedTerminal()
await publishTerminalEvents("session.completed", goalVerifiedCompletion ? { goalVerified: true } : undefined, "completed")
const completed = await options.sessions.setStatus(input.sessionID, "completed")
```

结论一句话：**让 Agent 不完成目标不罢休，靠的不是模型更有毅力，而是把完成权从模型手里收走，交给模型外的验收器、状态机和调度器。**

`beforeTerminal` 主分支要求存在 `goalRunID`、`goalMode` 为真且 `goalSupervisor` 不为 `false`，然后调用 `verifyNexumGoalTerminal`：

- 缺验收器：Goal 置 `blocked`（`goal_verifier_missing`），抛错“Goal 缺少业务验收器，无法确认目标完成”（`NexumGoalVerificationError`）。
- 返回 `passed`：Goal 完成并写完成时间。`incomplete` 或可恢复失败：Goal 保持 `active` 并返回 defer；不可恢复失败：置 `blocked`（`goal_verification_failed`）并抛错。

![验收器返回值与 Goal 落库状态](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/11-verifier-branches.png)  
*看图最右两列：除了 passed，其它返回都不会直接把目标送进 completed。*

验收输出会限长：`summary` 截到 1000 字符，`evidence` 最多 20 条、每条 500 字符。另外，Goal 处于 `active` 时存的 `verification.status` 可能显示 `failed`（非 `passed` 都记为 failed，原因看 `summary`）；criteria 状态也按整体验收统一刷新（`beforeTerminal` 内），逐项判断得放进 verifier。

有证据时先写 `goal.evidence.recorded`，再把 Supervisor 裁决写进 `goal.decision`。只要不是 `completed` 裁决，`deferCompletedTerminal()` 就会扣下终态：发 `session.recovery.pending`（`recovery: "goal_supervisor"`）和 `run.settled`（`recovery_waiting`），execution 结算为 `recovery_waiting`，Session 置回 `idle`；属于 `continue` 或 `recover` 时才安排自动续跑。

`scheduleGoalRecovery`同一 Session 只保留一个定时器，50ms 后复查 Session 处于目标模式且 `idle`，并要求 `canContinue` 或 GoalRun 仍为 `active`。若 `execution.attempt` 达到 `min(maxAttempts, maxRecoveryAttempts)`（默认上限 3），执行结算为 `recovery_exhausted`、Session 标 `failed`。未超预算就用 `mode: "recovery"` 重新 `start`，注入继续提示；启动被拒或抛错则重排定时器。

![终态拦截与自动续跑时序](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/04-checkpoint-sequence.png)  
*图里最容易误读的是 Session 的 `idle`：它不是目标完成，而是释放本轮模型调用和运行占用，50ms 后由定时器接着拉。*

## 6. 监督器的六个出口：靠谱的不罢休，必须会主动停手

小林担心自动续跑变成无限烧 Token，答案全在只有 43 行的 `packages/nexum-core/src/goal-supervisor.ts` 里：

| 决策 | reason | 触发条件（按判断顺序） |
| --- | --- | --- |
| `cancelled` | `user_cancelled` | 观察标记取消 |
| `blocked` | `unrecoverable_failure` | 不可恢复标记，或失败且不可恢复 |
| `needs_attention` | `no_progress` | 无进展计数 ≥ 阈值（默认 3） |
| `continue` | `pending_children` | 有未完成编排或活动子代理 |
| `recover` | `verification_failed` | 验证失败但 `recoverable: true` |
| `continue` / `completed` | `verification_incomplete` / `verification_passed` | 条件未全过续跑；全过且证据非空才完成 |

两个顺序细节很关键。第一，无进展检查排在 `pending_children` 前面——就算子任务还挂着，观察指纹连续不变撞线也照样停。第二，`beforeTerminal` 传给观察对象的 `cancelled` 写死为 `false`（`index.ts` 源码），真实用户取消走 Coding Loop 的取消 catch 分支发 `session.cancelled`，不靠这张表收尾。

测试里为什么恰好跑 5 次模型就触发 `needs_attention`？因为第 23 行先做阈值判断，第 41 行返回 `continue` 时才把相同指纹的计数加 1：

![无进展熔断五次调用推演](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/05-no-progress-table.png)  
*首次观察记 0，第二到第四次分别返回计数 1、2、3 并继续，第五次进来时已有计数 3 ≥ 阈值 3，直接判 `needs_attention` 不再续跑。*

指纹是 `createGoalObservationFingerprint`算的哈希，输入包含 `pendingOrchestration`、整个 `verification` 和 criteria 的 `id/status`。摘要与证据都在哈希里——verifier 塞时间戳或随机 ID 就会让计数归零，所以未推进时输出必须稳定。

界面上的状态映射也值得核对：

- `run-outcome.ts` 把 `verification_incomplete` 显示为 `checking_goal`、`no_progress` 为 `needs_attention`；只有带 `goalVerified` 标记的完成才是 `verified`。
- `needs_attention` 时 Session 停在 `idle` 不再自动跑；`canOfferContinue`（`chat-surface.tsx`）对目标模式返回 `false`，没有人工继续按钮，只能补发 Prompt。

## 7. 子代理、超时与重启：把中途掉线记进同一本账

模型一句“子代理还在跑”就收尾时，`shouldDeferTerminal`（`application/src/index.ts:847`）会检查编排是否未完成并推迟运行超时，让监督器按 `pending_children` 续跑；`beforeTerminal` 回调也不关子代理，等结算 Outbox 唤醒父级。

子 Session 创建时继承 `goalMode`（`subagent-coordinator.ts:169`），同样自动放行与答题；但子代理跑 Loop 会传 `goalSupervisor: false`，不另开用户级 GoalRun，而是过 `completionGate`：

```ts
if (child?.goalMode !== true) return { accepted: true }
if (child?.status !== "completed") return { accepted: false, failureCode: "child_not_terminal" }
if (!result.evidence?.some((evidence) => evidence.accepted)) return { accepted: false, failureCode: "evidence_missing" }
if (!result.acceptance?.accepted) return { accepted: false, failureCode: "acceptance_pending" }
return {
  accepted: Boolean(result.summary),
  ...(result.summary ? {} : { failureCode: "result_pending" }),
}
```

![父目标与子代理的分层门禁](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/06-subagent-gates.png)  
*分工是：子代理只对一份交付的证据负责，父 GoalRun 对原始用户目标的最终验收负责。子条目因门禁失败时，`goalMode` 下后续续跑项的 `continuationStatus` 仍保持 `pending`（`subagent-coordinator.ts:413`），留给父级换方案补救。*

超时或网络抖动走 Coding Loop 的恢复分支：`isGoalRecoverableError` 覆盖 `network_error`、`rate_limited`、`upstream_error`、`unavailable` 及 `ECONNREFUSED` 等连接错误。恢复未超预算时命中后发 `session.recovery.pending`（`recovery: "goal_mode"`）、Session 置 `idle` 并排定时器（有子任务时由子任务唤醒）。注意最后会 `throw error`：当前 `run` 的 Promise 拒绝，不等于后台目标放弃。

![三条恢复路径对比](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/12-recovery-paths.png)  
*三条路都可能把 Session 重新拉回 running，但触发源、账本和停止条件各不相同。*

进程重启靠两本持久化账本接着跑：

1. 执行账本：扫 Execution Store 中 `running` / `recovery_waiting` 记录，按原 `executionID` 与模型快照重启。坑点：`recoverExecution` 检查 `canContinue` 时不带继续提示，要求末尾历史是 user/tool 消息（`index.ts` 的 `canContinue`），否则停在 `not_continuable`。
2. 目标账本：`replayNexumGoalRun` 回放四类 `goal.*` 事实，冻结事实只准一次、证据去重、状态随决策恢复。Goal 在文件模式下存于 `goals.json`；不传 `executionJournal` 则不建 GoalRun。

## 8. 高潮验证：模型每次都只回完成，跑真实测试看结果

小林最后不再改提示词，而是让假模型每一轮都只输出 `completed` 就结束，把判断全交给 `goalVerifier`。在 `packages/nexum-core` 目录里（仓库根目录有禁跑测试守卫）执行仓库自带测试：

```bash
cd packages/nexum-core
bun test test/goal-supervisor-runtime.test.ts test/goal-admission.test.ts test/permission.test.ts
```

本文写作时的真实输出如下（另单独跑了 `test/goal-verification.test.ts`，结果为 `4 pass`、`0 fail`）：

```text
 22 pass
 0 fail
 63 expect() calls
Ran 22 tests across 3 files. [702.00ms]
```

`goal-supervisor-runtime.test.ts:46` 那个测试里，假模型每次都 `yield { type: "completed" }`，验收器第一次返回 `incomplete`（`recoverable: true`），第二次返回 `passed` 和证据 `["bun test"]`。断言结果非常干脆：

![只信自述与验收器接管的对比](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/07-repro-output.png)  
*模型从头到尾嘴硬说完成，journal 里的 `goal.decision` 序列却是 `["continue", "completed"]`，`calls.value` 恰好等于 2。第一次 `loop.run` 返回的是 `{ status: "idle" }`，最终 Session 状态是在后台续跑通过后才变成 `completed` 的。*

这就是“外部验收”和“提示词自律”的差别：模型可以不讲道理地自称完成，但只要验收器不点头，它就交不出带 `goalVerified: true` 的终态。

## 9. 落地清单：给自己的 Agent 装上这套闭环

小林第二天按六层接力重新设计执行环境，不再纠结 Prompt 第几句够不够凶。

![六层闭环速查卡](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/09-six-layers.png)  
*最不能省的是第 4 层和第 6 层：没有外部验收，前面只是语气更重的鸡汤；没有无进展和预算熔断，后面就是烧钱机器。*

在 Nexum 里落地，第一步是在 `createEmbeddedRuntime` 里注入 `goalVerifier`（`application/src/index.ts:827` 会透传给 Loop）。下面用真实接口和 Bun 的 `Bun.spawn` 写一个最小可用实现——直接跑测试看退出码，失败摘要截取末尾几行，不带时间戳以保证指纹稳定：

```ts
import { createEmbeddedRuntime } from "@nexum/application"

const runtime = createEmbeddedRuntime({
  goalVerifier: {
    async verify() {
      const proc = Bun.spawn(["bun", "test"], {
        cwd: "/workspace/demo",
        stdout: "pipe",
        stderr: "stdout",
      })
      const [exitCode, output] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
      ])
      const tail = output.trim().split("\n").slice(-5).join("\n") || "bun test 无输出"
      if (exitCode === 0) {
        return { status: "passed", summary: "bun test 全部通过", evidence: [tail] }
      }
      return { status: "incomplete", summary: tail, evidence: [tail], recoverable: true }
    },
  },
})
```

第二步是客户端操作。`packages/nexum-client/src/index.ts` 里 `create`、`createGoal`、`prompt` 都在 `client.experimental.nexum.session` 下，已有会话也能用 `setGoalMode` 开关：

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})

await client.experimental.nexum.session.createGoal({
  sessionID: session.id,
  objective: "修复工单 CSV 导出并保证测试通过",
  successCriteria: ["bun test 全部通过", "CSV 包含约定的 8 个字段"],
})

await client.experimental.nexum.session.prompt({
  sessionID: session.id,
  text: "修复工单 CSV 导出并保证测试通过",
})
```

订阅完成用 `client.experimental.nexum.session.events({ sessionID })`，判断时认 `session.completed` 事件且 `data.goalVerified === true`。接入前还要看清下面四个坑：

![Goal 接入四个坑](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/08-api-pitfalls.png)  
*其中最容易误用的是 `/verify` 和 Goal 控制路由：它们的行为都能直接在 `packages/nexum-server/src/index.ts` 的 Goal 路由 和 `goal-api.test.ts` 里核实。*

`/verify`（客户端 `verifyGoal`）接收外部传来的 `passed: true` 和 `summary` 就直接把 Goal 改成 `completed`，根本不调用 `goalVerifier`。它本质是外部或人工验收结果的写入口，别把它当成 Runtime 自动验收通过的证明。另外，`POST /goals` 和 `/resume` 只改 `goalStore`（后者生成 `executionID`），不会自己启动模型；真正触发 GoalRun 准入和执行的是随后的 Session Prompt，而且 `goalMode` 与未完结 Goal 要同时就位才会走自动续跑。

那什么时候不该用它？有人会问：“验收失败全标 `recoverable: true`，不就能一直修下去了？”问题是，权限层在目标模式下连 `deny` 都放行了，一旦验收器把不可逆错误误判成可恢复，重试就会放大破坏。生产写库、删数据、付费 API 批量调用这类没有快速机器反馈、或不可逆的操作，不适合默认配置下裸跑目标模式，除非你在 OS 沙箱或工具网关层另做了硬门禁。它最擅长的是反馈快、可重复验证的活：测试、编译、类型检查、健康检查和文件断言。

小林最后赶上了演示。他的顺序彻底变了：以前先写狠话、看到模型说完成就交付；现在先写验收条件与 verifier，再开 `goalMode` 提交 Prompt，最后只在事件流里看到带 `goalVerified: true` 的 `session.completed`（或读 journal 确认最后一条 `goal.decision` 是 `completed`）才点交付。他接受的代价也很明确：每个目标都得先翻译成机器能跑的检查，安全底线放到沙箱和工具网关里，不再指望模型的自觉和权限弹窗。

![不见证据不交差](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@04cd4d396c08f4718e88a7a512dcb1b16160bb33/artifacts/agent-goal-mode/13-meme-verified.png)  
*从“模型说完了我就信”到“不见证据不交差”，小林改的是动手顺序。*

## 开源项目与参考源码

本文拆解的是开源项目 [Nexum](https://github.com/lvdaxianer/nexum-AI)，一个基于 Bun 的可组合 Agent Runtime。微信公众号读者如果点不开外链，可在 GitHub 搜索 `lvdaxianer/nexum-AI`，或点击“阅读原文”进入仓库。

想快速对照原文，优先读这四个位置就够了：`nexum-core/src/goal-supervisor.ts`（裁决器）、`nexum-core/src/goal-verification.ts`（验收落库）、`nexum-core/src/index.ts` 中的 `beforeTerminal` 与 `scheduleGoalRecovery`（续跑主链），以及 `nexum-application/src/subagent-runtime.ts`（子代理门禁）。觉得有帮助欢迎去 GitHub 点个 Star；如果发现文中提到的文档与代码口径不一致之处该修正，也欢迎提 Issue 或 PR。
