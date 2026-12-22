# Design

## Context

当前模型流把 reasoning 内容视为有效增量，因此只要 Provider 持续产生 reasoning，单步就会继续运行。工作台的子代理 watchdog 也采用较宽的响应窗口，适合正常长任务，但无法识别“有心跳、无执行进展”的长时间思考。取消路径中，Coding Loop 会等待活动运行结算，子代理协调器也可能等待 runner 的取消 Promise，两个等待叠加后会放大页面上的卡住感。

## Goals / Non-Goals

**Goals:**

- 为“reasoning 已开始但流被打断”的模型步骤增加一次恢复路径。
- 恢复时复用已有上下文压缩和重试能力，最多触发一次，避免重复执行工具。
- 让模型流、Coding Loop、子代理和编排取消在有限时间内完成本地状态结算。
- 保持正常 reasoning、工具调用、父子并行和现有持久化恢复语义不变。

**Non-Goals:**

- 不按固定 30 秒粗暴终止所有模型思考。
- 不改变 Provider 协议、公开 HTTP API 或 worktree 合并策略。
- 不在取消时强制删除子代理 worktree；终态后的清理仍由现有生命周期策略负责。

## Decisions

### 1. 区分 reasoning 心跳与流空闲超时

首个 reasoning 仍然算有效增量，因此不会被首增量超时误判。持续产生 reasoning heartbeat 的模型流继续运行，不设置总思考时长上限；只有在已有 reasoning、尚无文本/tool-call/question 等可见输出时发生流空闲超时，才标记为 reasoning timeout 并进入恢复路径。这样保留“思考过程持续属于正常状态”的语义，同时能处理真正被上游打断的响应。

备选方案是直接缩短 `modelTimeoutMs` 或子代理 watchdog，但会误杀正常的工具等待和长模型输出，因此不采用。

### 2. 恢复只复用现有压缩路径，并设置单步幂等门

预算触发后，先取消当前流，再将超时错误标记为可压缩重试；Coding Loop 复用现有 `compactMessagesIfNeeded` 路径，单个模型步骤只允许一次恢复。恢复失败按现有 timeout/failure 语义结算，不递归重试。

### 3. 取消先结算本地状态，再等待上游清理

Coding Loop 的公开 `cancel` 不再无限等待活动 Promise，而是在本地取消状态和终态事件具备后返回；活动运行继续通过 AbortSignal 和 finally 完成资源清理。子代理协调器同样先持久化 cancelled 终态、解决 result waiter，再 best-effort 调用 runner.cancel。这样 UI 可以立即得到确定状态，迟到的 runner 结果通过终态幂等保护被忽略。

### 4. 取消测试覆盖“慢/不返回的 runner”

使用真实协调器和 Coding Loop 端口，构造只在取消后才结束的模型/runner，验证调用方收到唯一 cancelled 结果、父子 catalog 不再 active，且重复取消不产生第二组终态事件。

## Risks / Trade-offs

- [Risk] Provider 的 reasoning 心跳间隔超过流空闲超时 → 复用现有模型流空闲超时配置，由部署侧按 Provider 特性调整，不另设总时长硬上限。
- [Risk] 本地先结算而 Provider 仍在清理 → 依赖现有 execution claim 和终态幂等校验，迟到结果不得覆盖 cancelled 状态。
- [Risk] 压缩重试改变模型上下文 → 仅在预算明确耗尽且尚未进入工具执行的模型步骤触发，并保留原有 compaction 失败路径。

## Migration Plan

无需新增配置或数据迁移。发布前运行 Core、Application、Persistence 测试和工作台复杂任务/取消场景。
