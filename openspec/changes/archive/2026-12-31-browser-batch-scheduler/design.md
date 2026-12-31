# Design

## Context

现有 Core 已定义厂商无关的 Browser Port/Controller，Application 已将各个单步 Browser 能力暴露给模型，具体执行由 Playwright、browser-use、Chrome DevTools 等 Adapter 完成。当前缺少一个位于 Core 的批处理边界，因此模型可能通过底层代码执行工具发起过长的连续巡检。

## Goals / Non-Goals

**Goals:**

- 在 Core 提供与 Adapter 无关的有界批处理调度器。
- 用默认的小批次和时间预算避免一次调用跨越过多页面。
- 让单项失败、重试和部分成功都能被调用方观察。
- 让 Application 能提供独立 URL 巡检工具，同时复用现有 Controller 和权限边界。

**Non-Goals:**

- 不把点击、填写、登录等依赖动态 observation 的操作批量化。
- 不让 Adapter 自己决定批次策略。
- 不实现并发页面执行；同一个 Browser Session 的巡检保持有序。
- 不新增 HTTP API 或持久化 Job 表。

## Decisions

### 1. Core 持有调度策略

新增纯 TypeScript 调度模块，输入是有序工作项和异步执行函数，输出是按项归档的结果。这样调度逻辑可以在不启动浏览器的情况下测试，也不会把 Playwright 类型引入 Core。

### 2. 默认从单项开始，最多扩展到两项

默认 `maxBatchItems` 为 2，`maxBatchDurationMs` 为 6 秒，`maxActionsPerBatch` 为 8，`maxRetries` 为 1。调度器执行第一项后，只有预算和限制仍允许时才接纳下一项；当前项完成后才判断是否关闭批次，避免强制中断 Adapter 内部操作。

### 3. 预算是 admission budget，不是伪造的硬中断

调度器不会用 `Promise.race` 把底层浏览器调用强行截断，因为这样会留下未确定的页面状态。它会在每个新项开始前检查时间和动作预算，并把 `AbortSignal` 传给执行函数，允许 Adapter 在自身支持时协作取消。

`actionCount` 表示当前逻辑项进入批次时的一次性 admission cost，不是重试次数的乘积。重试只重放当前失败项，不会重放已完成项，也不会因为重试改变后续逻辑项的 admission cost；这样预算控制的是批次接纳规模，而不是伪造底层 Adapter 的精确动作计数。

### 4. 失败结果保持在批处理报告中

执行函数抛出的错误会被归一化为有界消息；重试只作用于当前项。调度器继续处理后续项，并以 `completed`、`partial` 或 `failed` 表示整体结果。

### 5. 独立 URL 巡检作为 Application 入口

Application 后续增加 `browser_inspect_batch`，只接受 URL 集合和观察选项。每个 URL 通过现有 Browser Controller 导航并观察；点击、填写、登录等操作不进入该入口，继续走现有工具。

## Risks / Trade-offs

- [底层 Adapter 单项调用本身可能超时] → 调度器只控制后续项的 admission，并通过 `AbortSignal` 提供协作取消；单项超时仍由现有 Adapter/Controller 负责。
- [批量快照可能产生较大结果] → 第一版默认关闭 DOM 和截图，只返回可访问性观察；沿用现有结果边界，后续再增加结果摘要策略。
- [模型仍可能选择底层 unsafe MCP Tool] → 高层批处理工具提供明确的多 URL 入口和描述；不删除或改变用户显式注册的 Passthrough Tool。

## Migration Plan

1. 先加入 Core 调度器和确定性单元测试。
2. 再加入 Protocol Tool 名称和 Application 高层工具，并补齐能力门控测试。
3. 运行 Core、Protocol、Application 包级测试和类型检查。
4. 若需要回退，移除高层工具注册即可，单步 Browser Tool 和现有 Adapter 不受影响。
