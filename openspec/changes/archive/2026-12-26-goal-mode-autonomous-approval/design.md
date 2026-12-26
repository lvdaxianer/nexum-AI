# Design

## Context

当前 Goal 模式的控制点分散在 Permission Broker、Question Port 和 Coding Loop：Permission Broker 只在未命中 `allow`/`deny` 策略且不要求显式同意时自动放行；Question Port 会把所有问题交给用户；Coding Loop 的 Goal 提示词只能影响模型，不能约束 Runtime 的终态。

目标模式需要在 Runtime 边界落实“默认同意、持续推进”：新请求要自动处理，模式切换时已经挂起的请求也要被结算；模型说完成时必须经过可验证的完成门禁。

## Goals / Non-Goals

**Goals:**

- Goal 模式下所有 Permission 统一返回 `allow`，不写永久策略。
- Goal 模式下 Question 按推荐选项自动回答；没有推荐项时使用第一个选项。
- 启用 Goal 模式时结算已挂起的 Permission 和 Question，并恢复等待中的执行。
- 有显式 Goal 和成功条件时，终态必须经过 verifier；没有显式条件时生成临时验收契约并明确标记为推断。
- 保留普通模式、用户取消、不可恢复失败以及操作系统/沙箱硬边界。

**Non-Goals:**

- 不把 Goal 模式改成永久的全局权限策略。
- 不删除 Permission、Question、Session 执行的取消接口。
- 不实现一个能理解所有业务领域的通用验收器；业务验收由可配置 verifier 或现有领域检查提供。
- 不改变 HTTP 路由形状、Protocol 事件形状或生成 Client 文件。

## Decisions

### 1. Permission 在 Broker 入口短路

Broker 先读取 Session 的 Goal 模式状态，再进入策略求值。Goal 模式直接返回 `allow`，因此 `deny`、`ask` 和 `requiresExplicitConsent` 都不会创建 pending，也不会修改策略 Store。该短路只影响 Broker 的交互决策，工具执行仍必须经过既有 OS、工作区和沙箱边界。

Broker 增加一个按 Session 结算 pending Permission 的内部能力。它复用现有一次性 reply 语义，不调用“始终允许”，因此不会落永久规则；结算动作删除 interaction 记录并 resolve 等待 Promise。

### 2. Question 使用确定性的推荐选择器

Question Port 在 `ask` 入口检查 Goal 模式。每个问题先收集选项中被显式标记为“推荐”的选项；单选取第一个推荐项，多选取全部推荐项；没有推荐项时取第一个选项。选择器是纯同步逻辑，避免再次调用模型或产生新的不确定交互。

Question Port 增加按 Session 结算 pending Question 的能力。启用 Goal 模式时，Application 组合层调用 Permission 和 Question 的 activation hook，使现有等待者获得与新请求相同的答案并继续 Coding Loop。

### 3. Session 切换是唯一联动入口

Application 组合器包装 `setGoalMode`：先持久化 Session 状态，再在从关闭切换为开启时调用两个交互端口的 activation hook。Server 直接接入外部自定义端口时，也在同一个 Goal 模式更新处理器中执行相同联动，避免只更新数据库而留下悬挂请求。

activation 操作必须是幂等的：pending Map 中不存在的请求跳过；已被用户回复、取消或其他恢复路径处理的请求不重复 resolve。

### 4. 完成门禁只约束可验证 Goal

Coding Loop 在 `beforeTerminal("completed")` 之前读取当前 Session 的活动 Goal。若 Goal 带有显式成功条件，则调用注入的 `NexumGoalVerifier`：

- `passed`：写入 verification evidence，允许进入 completed；
- `incomplete`：保留 Goal active，向当前执行追加未满足条件，要求继续；
- `failed`：按 verifier 给出的 recoverability 进入 active 或 blocked/failed，并只返回 caller-safe 摘要。

没有显式 Goal 或没有配置领域 verifier 时，不伪造“业务已验收”：Runtime 只建立由 objective 和项目规则推导出的临时最小清单，并在状态中标记 `inferred`。这类 Session 继续使用已有 Goal prompt、恢复和安全终止语义；未来接入领域 verifier 后，才可以把它升级为外部可验证的完成。

### 5. 兼容与失败边界

普通模式保持现有策略和人工 Question 流程。用户取消、Session interruption、不可恢复执行错误不被 Goal 自动同意吞掉。Goal 自动同意只处理“需要用户选择”的交互，不能绕过 OS 权限、容器隔离、进程信号和工具自身的安全拒绝。

## Data Flow

```text
setGoalMode(true)
  -> persist Session.goalMode
  -> Permission.activate(session) -> allow-once pending -> resume tool
  -> Question.activate(session)  -> recommended answer -> resume model

new tool/question request
  -> read Goal mode
  -> Goal: deterministic auto decision
  -> Normal: existing policy / pending interaction

model terminal(completed)
  -> active Goal with criteria? -> verifier
       passed     -> completed
       incomplete -> continuation + active
       failed     -> recoverable continuation or blocked/failed
  -> no explicit criteria -> inferred checklist, no verified business claim
```

## Risks / Trade-offs

- [Goal 覆盖显式 deny 可能扩大工具可见范围] → 只在用户明确开启 Goal 模式时生效，且保留 OS/沙箱硬边界；审计记录仍记录实际工具调用。
- [模式切换与 pending reply 并发] → activation 只处理当前 pending Map，reply/activation 都通过一次性删除和 Promise resolve 保证重复调用无效。
- [推荐标记不是独立字段] → 优先读取 Question option 的既有文本标记；未来增加 typed recommendation 字段时只替换边界选择器，不改变端口行为。
- [没有业务 verifier 时无法判断领域完成] → 明确记录 inferred，不把模型自述变成 verified；允许后续通过领域 verifier 补齐验收。

## Migration Plan

1. 在 Core 为 Permission、Question 和完成门禁补充失败测试。
2. 实现 Permission Broker 的 Goal 短路和 pending activation。
3. 实现 Question 推荐选择和 pending activation，并接入 Application/Server 的 Goal 切换联动。
4. 接入可选 Goal verifier 和 terminal gate，补充显式条件与无条件场景。
5. 运行受影响包测试、类型检查、根检查、OpenSpec strict 和代码审查；按任务分支提交并合并。

## Open Questions

无。推荐标记的兼容解析规则会在实现和测试中固定为既有文本中的“推荐”标记，未标记时回退第一项。
