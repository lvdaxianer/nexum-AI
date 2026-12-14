# Design

## Context

当前两类流式协议都把上游 `ReadableStream` 直接映射为 Core 增量：Chat Completions 主要等待 `[DONE]`，Responses 主要等待 `response.completed`。部分兼容网关会在已经发送有效增量后保持连接、直接 EOF 或不发送协议终止事件，导致 `reader.read()` 长时间等待。Core 已有按单次增量读取的超时和 `AbortSignal`，但适配器没有在取消路径主动关闭 reader，开发运行时也没有显式传入模型等待边界。详见 `proposal.md` 和对应规格。

## Goals / Non-Goals

**Goals:**

- 让 Chat Completions 与 Responses 的流在协议终止、干净 EOF、取消和超时四种路径上都能唯一收敛。
- 保留现有增量事件顺序，使 UI 可以在模型仍输出时持续显示文本/推理内容。
- 让 Core 的模型等待边界实际覆盖默认开发运行时，并保证取消或超时后执行记录进入终态。
- 使用真实 `ReadableStream` fixture 覆盖增量、EOF、终止、取消和异常，不复制生产解析逻辑。

**Non-Goals:**

- 不改变 Provider Adapter、Preset、模型矩阵或用户自定义适配器的协议抽象。
- 不增加新的公共 HTTP 字段，不修改请求 payload，也不重新设计 Chat Surface。
- 不对已经产生可见增量的流做自动重试，避免重复内容。

## Decisions

### 1. 终止语义由适配器统一归一化

Chat Completions 遇到 `[DONE]` 或在已经解析出有效 payload 后干净 EOF，都只产生一次 `completed`；Responses 遇到官方完成事件或有效增量后的干净 EOF，也只产生一次 `completed`。空流仍报告 `invalid_response`，协议错误仍报告 `upstream_error`。这样兼容网关不需要伪造一个终止事件，Core 仍只消费稳定的协议中立 chunk。

备选方案是要求每个网关严格发送终止事件，但这无法解决当前自定义兼容端点的实际行为；把 EOF 视为成功只对已确认有效 payload 的流开放，可避免把空响应误判为成功。

### 2. reader 生命周期与 AbortSignal 双向绑定

流读取在 `finally` 中统一执行 `reader.cancel()` 后 `releaseLock()`，并在 signal 触发时主动取消 reader，让正在等待的 `reader.read()` 立即返回或抛错。取消异常沿用 Core 现有错误分类，由 Core 的 run 取消路径负责最终状态；适配器不吞掉真实协议错误。

备选方案是只依赖 `fetch` 的 signal。实践中 fetch 已完成而 body reader 仍等待的兼容网关无法靠它可靠收敛，因此必须在 reader 层补齐清理。

### 3. 继续使用 Core 的单增量 idle timeout

不新增公共配置字段。Core 继续以每次 `iterator.next()` 为边界实施 `modelTimeoutMs`，在默认开发运行时显式设置一个有限值，使“长时间没有新增量”可恢复；已有 `runTimeoutMs` 继续负责整次运行的总边界。这样不把正常的长回答误判为总时长超时，也不改变协议适配器的职责。

### 4. 用单一终态出口防止重复完成

适配器通过局部 `terminated`/`completed` 状态保证只发一次终止 chunk，Core 继续由既有 `execute` catch/finally 负责发布运行终态和释放 `activeRuns`。回归测试同时检查模型迭代结束、Session 状态和执行记录，防止出现“Session 已取消但 task 仍 running”。

## Risks / Trade-offs

- [网关在 EOF 前丢失 usage 或 finish reason] → 仍完成响应，缺失字段保持 undefined；调用方不应把 usage 当作终止条件。
- [服务端把短暂网络断开表现为 EOF] → 只有已解析有效 payload 的 EOF 才成功；首个 payload 前断开仍按网络/无效响应失败。
- [取消与正常 EOF 同时到达] → signal 优先由 reader cleanup 收敛，终态标志阻止重复完成；Core 依据运行取消状态决定最终 Session 事件。
- [默认 idle timeout 过短] → 仅设置开发运行时默认值，保留显式配置覆盖；测试使用短超时验证边界。

## Migration Plan

1. 先以失败测试锁定两个适配器的 EOF、取消和重复终止行为。
2. 实现 reader cleanup、EOF 终止归一化和开发运行时模型 timeout；运行 integrations/core 定向测试。
3. 运行包级 typecheck、根目录 `bun run check` 和相关端到端/构建检查。
4. 若线上出现兼容性回归，可回滚本次适配器和运行时改动；协议配置与持久化模型不需要迁移。

