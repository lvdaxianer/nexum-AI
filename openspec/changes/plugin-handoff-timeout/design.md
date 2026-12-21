# Design

## Context

当前 Plugin 模型端口用 `AbortController.abort()` 触发超时，但 `for await` 正在等待的 Provider 异步迭代器可能不实现取消，导致控制流无法进入错误处理分支。

## Decision

改为手动消费模型异步迭代器，并对每次 `next()` 使用本地 `Promise.race`：空闲超时使用 `timeoutMs`，总时限使用从调用开始计算的剩余预算。任一预算耗尽都先设置稳定错误状态、发出 abort，再直接拒绝当前迭代；主 Loop 继续沿用现有的超时 fail-open 分支。

## Trade-offs

- Provider 若忽略取消，底层未完成 Promise 可能仍在自己的传输层收尾，但宿主调用不会继续等待它。
- 超时由宿主强制决定，可能丢弃超时边界之后才到达的模型输出；这是避免 Session 永久卡住的必要取舍。
