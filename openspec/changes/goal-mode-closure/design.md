# Design

## Context

父子结算已经通过持久化的 child entry 和 parent runtime message 保留事实，但当前有两个缺口：结算排空入口会并发调用多个 continuation；目标模式只参与 Permission Broker，模型没有收到“目标必须闭环”的运行时契约。父本轮 execution 可以先结束，但子代理结算必须重新唤醒父 Session，不能把本轮结束当成目标完成。详见 `proposal.md` 与两个 spec delta。

## Goals / Non-Goals

**Goals:**

- 对同一父 Session 使用单一串行 drain，按持久化顺序逐条投递 settlement，并让每条 continuation 在安全边界最多启动一次。
- 在模型可见的临时 system context 中注入目标模式契约，使目标模式不会把阶段性回执或等待状态当成终点。
- 让失败的 continuation 保持可恢复状态，并由后续安全 drain 重试，而不是静默丢失。
- 用回归测试锁定并发 8 子代理和目标模式多阶段继续的行为。

**Non-Goals:**

- 不重新设计 Goal object 的存储、验证器或 HTTP API。
- 不改变普通模式的 prompt、权限决策、取消语义或子代理并发上限。
- 不把模型文本判断升级为自动成功验证；本变更只阻止明显的提前终止并保证 runtime 结算闭环。

## Decisions

### 1. 复用父 Session 的持久化 settlement 状态，串行化 drain

`flushSettlements` 和后台 drain 统一走同一个父 Session 级排空流程。父本轮 execution 不再等待所有 child；child 终态持久化后由 drain 投递 settlement，并在父 Session 已结束本轮时启动一次 continuation。每轮只选择一条尚未完成的 settlement，等待其 delivery/continuation 的结果，再重新读取 store 选择下一条。这样可以避免 `Promise.all` 让多个父 continuation 同时争抢同一 execution claim，也能在 continuation 失败后保留 `pending` 并由后续 drain 重试。

备选方案是给每条 continuation 增加独立锁或为父 Session 建数据库队列；当前 runtime 已有 `queueForParent` 和 `settlementDrains`，复用现有边界可以减少新的持久化状态和迁移风险。

### 2. 目标模式只注入临时 system context

在 `injectTemporaryContext` 中根据当前 Session 的 `goalMode` 注入固定 source ID 的目标模式契约。它不写入 canonical history，因此不会污染用户可见历史或重复累积；每次 continuation/recovery 都会重新获得该约束。

备选方案是修改默认角色 prompt 或把目标文本写入用户消息。前者会影响关闭目标模式的 Session，后者会改变历史与幂等语义，因此都不采用。

### 3. continuation 完成后重新扫描，而不是假定只剩一条

每次 continuation 返回后重新从 store 读取父 Session 的所有 direct child entries，并检查 `delivered` 与 `continuationStatus`。不会依赖内存中的旧列表，确保异步 child result 在 drain 期间到达时仍可被发现。

## Risks / Trade-offs

- [Risk] 串行 continuation 使大量子代理结算的总耗时增加 → 这是同一父 Session execution claim 的必要顺序；子代理本身仍并行运行，且只串行化父侧安全边界。
- [Risk] 模型仍可能错误声称目标完成 → 目标对象的验证与 success criteria 不在本次实现范围；测试只保证 runtime 不因部分 settlement 自动提前结束。
- [Risk] continuation 失败后反复重试 → 复用已有幂等 settlement ID，并在父 Session 终态或取消时转为 blocked；不新增无界重试线程。
- [Risk] 目标模式 system prompt 增大上下文 → 使用短、固定、sourceID 可替换的临时消息，不落盘且不重复追加。

## Migration Plan

1. 先新增失败回归测试，确认 8 条同时结算会遗留 pending 且目标模式缺少持续约束。
2. 实现串行 drain 与目标模式临时 context，再运行 Core/Application focused tests。
3. 运行 `bun run check`、OpenSpec strict validation 和 code review gate。
4. 在浏览器中执行复杂跨模块任务，要求 30 个真实子代理全部有终态，再重复 10 轮观察是否提前停止。
5. 任务分支提交后通过 `--no-ff` 合并到 `multilingual-docs`；若验证失败，回滚该 merge commit，不改动 `multilingual-docs` 的既有提交。
