# Design

## 目标

让已经通过 admission 的执行拥有完整的终态保证。模型快照失效是执行前失败，但对调用方而言仍然属于本轮运行的一部分，不能以未分类的 Promise rejection 结束。

## 方案

将 Coding Loop 的主 `try/catch` 边界前移，覆盖 Session 读取、模型快照解析、历史读取、Prompt 组装和现有模型/工具循环。生命周期发布函数在执行前置校验前初始化，并在发送 `session.started`、`run.started` 后执行校验；因此前置失败和模型调用失败共享同一套 `beforeTerminal`、安全错误摘要、Session 状态更新与 execution settlement。

`run.usage` 在没有模型调用时仍发布零调用摘要。错误详情继续由现有 `failureCodeFor` 和 caller-safe 事件数据处理，不把模型配置、凭据或原始异常暴露给客户端。正常完成、取消、超时和失败路径保持现有顺序与语义。

## 测试策略

- 使用真实 Core Coding Loop、内存 Session Store 和 execution store。
- 创建带模型快照的 Session，让 `modelSnapshotPort.resolve` 返回不可用，并让模型端口记录调用次数。
- 断言运行 Promise 失败、Session 为 `failed`、execution 为 `failed`、事件包含唯一 settled 终态，并且模型调用次数为零。
- 运行 Core 生命周期聚焦测试，再运行仓库级 `bun run check`。

## 风险与边界

- 前移 `try/catch` 可能让极早期错误也发布生命周期事件；这是有意行为，因为 admission 已经占用并声明了本轮执行。
- 不改变已完成 Session 的恢复策略、不自动替换失效模型快照，也不增加重试；用户可在终态后按现有 continue/retry 能力处理。
