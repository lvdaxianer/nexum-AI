# 模型适配器流式响应可靠性设计

## 背景

自定义 Chat Completions 兼容端点可能持续保持 SSE 连接，不发送 `[DONE]`；Responses 兼容端点也可能在输出后直接 EOF。当前适配器在这些情况下无法把响应交给 Core，取消时也未必能关闭 body reader，因此 UI 会停在“Agent 正在回复”，Session 与 task 状态可能不一致。

## 设计

1. 两个流式适配器都将“协议完成事件”和“有效 payload 后的干净 EOF”归一化为一次 `completed`。
2. 流 reader 与 `AbortSignal` 绑定，在取消、超时、异常和正常结束时执行 `cancel`/`releaseLock`，不吞掉协议错误。
3. 保留 Core 现有单增量 idle timeout，并给默认开发运行时显式设置有限模型等待值；不新增公共协议字段。
4. 用真实 `ReadableStream` 测试增量顺序、EOF、取消、异常和唯一终态；Core 回归测试确认取消/超时不会留下 running execution。

## 边界

本次只修复模型流的生命周期与终态收敛，不修改 Provider Adapter/Preset/模型矩阵，也不改变 Chat Surface 的交互协议。

## 验证

- integrations：Chat Completions 与 Responses 的流解析/清理测试。
- core：模型 idle timeout、取消和 execution terminal state 测试。
- 全量：受影响包 typecheck 与根目录 `bun run check`。
