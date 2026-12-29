# 运行结果与下一步动作分流设计

## 目标

修复目标模式下“等待用户补充信息”“目标未验收”“可恢复失败”和“不可恢复失败”被统一显示为“运行失败，可继续执行”的问题。目标模式采用默认策略 C：可合理推断的选项自动采用并记录假设；会影响目标、权限、安全或验收结果的关键信息才暂停等待用户。

## 当前问题

Runtime 的 Session 状态只有 `running`、`completed`、`failed`、`cancelled`，但用户下一步动作并不等同于运行结果：

- 结构化 `question.request` 可以进入等待回答，但模型直接输出文字问题时没有结构化交互状态。
- `canContinue` 只允许最后一条 canonical message 是 `user` 或 `tool` 时继续，因此最后一条是 `assistant` 的澄清问题时会返回“Session 没有可继续的上下文”。
- ChatSurface 在 `run.settled` 和终态事件中无条件使用 `runFailedContinue`，即使目标模式已经禁止人工继续入口，或者 Runtime 明确不能继续。
- 目标监督器已经提供 `verification_incomplete`、`orchestration_waiting`、`no_progress` 和 `unrecoverable_failure` 原因，但这些原因没有统一投影为用户可理解的下一步动作。

## 设计

### 1. 保留运行生命周期，增加终态动作语义

不把所有状态扩展成一个巨大的枚举，而是在展示层根据已有 Session 快照、交互投影和事件数据计算 `ChatRunOutcome`：

```text
running
waiting_user_input
waiting_permission
recovering
retryable_failure
blocked_failure
goal_blocked
checking_goal
continuing_goal
completed
cancelled
```

优先级固定为：待回答 Question > 待处理 Permission > 目标恢复/监督原因 > Runtime recovery_required > running/failed/completed/cancelled。

### 2. 终态事件携带是否可续跑

Core 在发布失败终态前根据 canonical history 计算 `continuationAvailable`，将其带入 `run.failed`、`session.failed` 和 `run.settled` 的安全事件摘要。该字段只表达是否存在可安全重放的 user/tool 上下文，不表示目标已经达成。

ChatSurface 只在 `failed + continuationAvailable` 且非目标模式时显示“运行失败，可继续执行”。目标模式不显示人工继续入口；`failed + !continuationAvailable` 显示“运行失败，无法自动续跑，请提交新指令”。

### 3. 目标监督事件使用专用文案

将监督事件映射为：

- `verification_incomplete`：`目标未验收，继续推进中`
- `orchestration_waiting` / `required_children_active`：`子任务仍在执行，父任务将自动继续`
- `no_progress`：`目标暂未取得进展，需要关注`
- `unrecoverable_failure`：`目标无法自动恢复`（`goal_blocked`）
- `session.completed + goalVerified`：`目标已验收`

这些事件不再复用普通失败文案。

### 4. 计划确认与目标授权

“已经给出计划，询问是否开始执行”是独立场景，不等同于业务澄清：

- 普通模式：可以显示“等待确认执行计划”，由用户选择开始或修改计划。
- 目标模式：用户已经提交了原始目标，目标模式本身就是持续执行授权；模型不得再询问“是否开始”“需要我继续吗”或“是否按计划执行”。计划生成后必须直接执行第一个可执行步骤。
- 如果模型仍然输出这类确认问题，目标监督器在下一次自动推进时注入 continuation hint：`目标已获得执行授权，立即按计划继续，不要等待再次确认`；该恢复过程记录为 `checking_goal`/`continuing_goal`，不记录为普通失败。

只有涉及不可逆外部影响、明确安全边界或无法推断的业务规则时，才允许进入 `waiting_user_input`。

### 5. 目标模式提示约束

补充 `goal-mode.txt`：

- 能由合理默认值解决的问题，直接采用默认值、记录假设并继续。
- 不要用普通文本向用户提出澄清问题后结束执行。
- 必须依赖用户输入时，调用结构化 `question` 工具；目标模式会使用推荐选项或第一项自动回答。
- 只有影响目标、权限、安全或验收的不可推断信息，才允许进入等待用户状态。

## 数据流

```text
模型/工具结果
      |
      v
Core 计算 terminal outcome + continuationAvailable
      |
      +--> run/session 事件（带安全摘要）
      +--> Session 快照（已有 pending/recovery/task 字段）
      |
      v
ChatSurface 统一计算 ChatRunOutcome
      |
      +--> 状态胶囊
      +--> 终态消息
      +--> 继续/重试入口
```

## 验收条件

1. 目标模式下模型使用结构化 Question 时，不显示失败文案；有推荐项时自动继续。
2. 目标监督的四种原因显示各自文案，不再显示“运行失败，可继续执行”。
3. 可安全重放时，普通模式显示可继续；目标模式不显示人工继续按钮。
4. 无可续跑上下文时，显示“无法自动续跑，请提交新指令”，且不会触发 continue API。
5. 目标模式下，模型输出“是否开始执行”类确认问题后，系统自动继续第一个计划步骤，不要求用户再次发送确认。
6. 目标模式提示要求模型对可推断问题自动决策，对关键不可推断问题使用结构化 Question。
7. Core、ChatSurface 和现有目标监督测试全部通过，协议变更后重新生成 client。

## 非目标

- 不通过正则猜测普通 assistant 文本是否是问题。
- 不让目标模式替用户臆造高风险业务规则。
- 不改变已有权限、取消、重试和 GoalRun 验收判定逻辑。
