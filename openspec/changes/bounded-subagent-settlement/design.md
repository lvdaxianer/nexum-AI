# Design

## Context

父协调器当前按子代理逐条追加 runtime user message，并把结果摘要放入父历史。子结果本身已经在子代理目录和 child Session 历史中持久化，因此父历史中的完整摘要属于重复数据；重复数据会随多轮任务累积并触发模型上下文上限。

## Goals / Non-Goals

**Goals:**

- 使父模型看到的结算上下文有固定上限。
- 保留父唤醒、continuation 幂等和状态计数。
- 保留完整 child result 的持久化读取能力。
- 让并发结算更新不会丢失父历史中的其他消息。

**Non-Goals:**

- 不改变子代理创建、执行、取消和结果收集 API。
- 不把完整 child transcript 搬到父 Session。
- 不在本任务中实现跨进程集群调度或新的压缩模型。

## Decisions

### 1. 使用单条父级聚合投影

父 Session 使用稳定的 parent-scoped `sourceID` 保存一条聚合结算消息。消息只包含全体子代理的状态计数、当前未终态计数，以及有限数量的最近结果引用；每次新结算都替换同一来源消息。这样 300 个子代理不会产生 300 条父级消息。

备选方案是逐条截断摘要。该方案仍会随轮数线性增长，不能保证 30×10 的长期边界，因此不采用。

### 2. 以 MessageStore 原子 upsert 作为写入边界

MessageStore 增加按 `sourceID` 原子替换消息的可选端口，并由内存和文件实现提供。协调器优先调用该端口；旧适配器使用串行 load/save 兼容路径。替换只定位 runtime 聚合消息，不触碰其他 canonical 消息。

### 3. 完整结果只通过引用访问

子代理结果继续保存完整的 `resultID`、状态和 child Session 事实。父投影只携带 `resultID`、childSessionID、状态和失败码等安全元数据；需要详情时仍走既有 `subagent_collect`。

### 4. 聚合内容使用固定预算

聚合消息设置字符上限，并优先保留计数和失败引用，超过预算时省略较旧的成功引用并注明可通过结果目录复核。截断逻辑在边界完成，避免模型上下文因单个子摘要重新膨胀。

### 5. 父恢复显式接收最新聚合状态

稳定 `sourceID` 的 upsert 会保留消息在 canonical history 中的原排序位置；如果后续已经产生了 assistant 或 tool 消息，单纯读取最后一条历史消息可能拿到旧状态。协调器在唤醒父 Session 时重新读取当前聚合投影，并通过一次性 `continuationHint` 注入下一次模型调用。该提示不写回历史，因此不会产生重复消息或扩大持久化上下文。

## Risks / Trade-offs

- [Risk] 父模型不能从结算消息直接看到每个 child 的完整结论 → 投影明确提供结果引用，完整内容仍可显式收集。
- [Risk] 旧 MessageStore 未实现 upsert → 保留兼容 fallback，并让内置实现覆盖原子路径。
- [Risk] 聚合投影更新与父模型读取并发 → 以 MessageStore 原子更新和稳定 sourceID 去重，避免重复或覆盖其他消息。
- [Risk] canonical history 的消息排序落后于最新投影 → continuation hint 直接携带当前 sourceID 投影，避免父模型按旧的末条消息判断批次进度。

## Migration Plan

无需数据迁移。旧的逐条 settlement 消息仍可读取；新通知使用新的聚合 sourceID。升级后新结算不会继续追加长摘要。
