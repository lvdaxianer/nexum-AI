# Proposal

## Why

需求编排 Plugin 通过 AbortSignal 和总时限保护分析模型，但底层 Provider 若忽略 AbortSignal，宿主仍会等待未完成的异步迭代器，导致分析阶段长期占用父 Session，Runtime 无法接管并执行子代理。

## What Changes

- 为 Plugin 模型流增加迭代器级的空闲超时和总时限竞速，不依赖 Provider 正确响应 AbortSignal。
- 超时后将控制权交回主 Coding Loop，使需求编排 Plugin 的 fail-open 提示能够触发 Runtime 侧继续拆解和执行。
- 保留已有 Plugin 超时事件、错误语义和正常流式输出行为。

## Capabilities

### Modified Capabilities

- `plugin-runtime`: Plugin 模型调用必须在本地时限内返回，即使 Provider 不响应取消信号。
- `requirement-orchestration`: 编排分析超时后主 Loop 可继续执行，不被悬挂的 Provider 流阻塞。

## Impact

- 影响 `packages/nexum-application` 的 Plugin 模型端口及测试。
- 不改变 Plugin 公共协议、模型调用参数或编排计划结构，不需要生成客户端代码。
