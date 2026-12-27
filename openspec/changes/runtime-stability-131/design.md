# Design

## Context

当前发布构建把 `playwright@1.60.0` 作为运行时依赖写入产物，且根 catalog 与 `@playwright/test` 也固定在该版本。Core 的 thinking heartbeat 在 interval 回调中以未等待的 Promise 发布事件，调用方在 `finally` 中同步清理 timer；ChatSurface 已有部分迟到事件过滤，但没有把所有 run-level terminal 事件统一收口为终态。Client 的 JSON 和 SSE 请求路径分别直接调用 `response.json()`，无法安全处理网关 HTML 错误页。

## Goals / Non-Goals

**Goals:**

- 发布构建与 workspace 依赖统一升级到 Playwright 1.65.2，并通过依赖树检查排除 1.60.0。
- 为 heartbeat 建立可等待的停止屏障，保证 terminal 发布前没有未完成的 thinking publish。
- 让 ChatSurface 的终态不可被迟到活动事件复活，并识别 run-level terminal 事件。
- 让 JSON API 与 SSE 统一使用 Content-Type 感知的稳定错误解析。
- 用真实实现的单元测试覆盖用户列出的七个回归场景。

**Non-Goals:**

- 不修改 `node_modules` 中的第三方代码。
- 不重写 Playwright 内部 timeout 实现；若升级后仍发现仓库自有 deadline 计算，则只在自有实现中加入非负检查。
- 不新增 HTTP 路由，不改变已有 NexumClientError 构造函数的公共字段形状。
- 不在本轮执行 npm publish；先完成修复与验证，发布准备留到后续用户确认。

## Decisions

### 1. 依赖升级优先于 vendor patch

将根 catalog 的 `@playwright/test`、integrations 的直接 `playwright` 和发布脚本生成的 `playwright` runtime dependency 统一到 1.65.2，并重新生成 `bun.lock`。这样修复会进入实际发布包和 workspace，而不是只对当前安装目录生效。备选方案是在 Playwright 源码中 patch `setTimeout`，但不可维护且会被重新安装覆盖。

### 2. Heartbeat 使用单一 in-flight barrier

heartbeat 维护 `stopped`、`publishing`、`inFlight` 三个局部状态。interval tick 在 stopped 或已有 publish 时直接返回；publish 通过 `Promise.resolve(...).catch(...).finally(...)` 收敛 rejection；stop 先设置 stopped、清理 interval，再 `await inFlight`。调用方的 `finally` 使用 `await stopThinkingHeartbeat()`。相比把每次 publish 串成无限队列，该方案保持心跳最多一个并发发布，停止语义清晰且不会积压事件。

### 3. Terminal 状态在状态应用入口统一封锁

ChatSurface 继续使用 `shouldApplyChatStatusEvent` 作为事件状态入口的第一道 guard，并把 run.completed/run.failed/run.cancelled/run.timeout 纳入 terminal event。run-level terminal 事件直接设置状态；终态之后只有 terminal event 可继续处理，thinking、reasoning、text 和 tool 事件全部被忽略。保留 model attempt/run started 对历史兼容的原因是它们不会由本轮迟到 heartbeat 改写状态，但不会允许本轮活动事件绕过 terminal guard。

### 4. 响应解析先 text 后 JSON

新增内部 `readResponsePayload`，先读取 body 文本，再以小写 Content-Type 判断 JSON；JSON 解析失败和非 JSON 都返回安全的 payload/rawText/contentType 三元结果。`requestJson` 和 `requestEvents` 对非 2xx 统一调用稳定错误映射，HTML 错误使用明确的网关错误消息，结构化 JSON 保留原有 `errorCode`、`message`、`traceId`。

## Risks / Trade-offs

- [Risk] Playwright 1.65.2 可能带来浏览器二进制或 API 兼容变化 → 运行 integrations、root check、build 和依赖树验证；源码不使用版本特有 API。
- [Risk] heartbeat publish 失败被吞掉后无法直接通知调用方 → 继续依赖运行终态和已有错误事件，避免遥测失败阻塞业务结算；测试验证无 unhandled rejection。
- [Risk] 终态前已收到 run.completed 但后续仍有 session.completed/run.settled → 状态应用保持终态，终态事件仍可幂等处理，不重复启动活动态。
- [Risk] 非 JSON 错误的原文可能包含敏感信息 → 只保留最多 500 个字符用于内部错误对象，不把 rawText拼入默认用户消息。

## Migration Plan

1. 在任务 worktree 中按 TDD 先添加 focused regression tests，再实现最小修复。
2. 运行受影响 package 的 unit tests、typecheck、根 `bun run check` 和 `bun run build`。
3. 用 `npm ls playwright playwright-core` 和构建产物 manifest 确认没有 1.60.0。
4. 通过 OpenSpec、代码审查和发布前验证后合并到 `develop`；npm 发布不在当前修复阶段执行。
