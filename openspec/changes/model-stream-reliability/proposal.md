# Proposal

## Why

当前 Chat Completions 适配器在上游 SSE 没有及时发送 `[DONE]`、连接空闲或用户取消时，可能长期等待底层流读取，Session 会一直显示“Agent 正在回复”，最终无法可靠结束。模型探测只能验证首个增量，不能证明完整流和取消链路已经收敛，因此需要补齐模型流的终止、取消和超时语义。

## What Changes

- 让 Chat Completions 流式解析同时支持正常 `[DONE]`、EOF 正常结束和异常断流。
- 将 AbortSignal 传递到流读取过程，取消或超时时主动关闭响应 reader。
- 为模型流读取提供可配置的空闲超时，并让默认开发运行时具备有限等待边界。
- 保证模型流只产生一个完成或失败终态，不在可见增量后自动重放同一请求。
- 让运行时在模型超时、取消和上游断流后正确发布终态并释放执行记录。
- 补充适配器、Core 生命周期和 ChatSurface 相关测试，验证流式增量、EOF、取消、超时和失败恢复。

## Capabilities

### New Capabilities

- `model-stream-termination`: 定义模型协议流的增量顺序、正常终止、异常断流、取消和超时语义。

### Modified Capabilities

- `nexum-model-reliability`: 模型流必须具有可取消且有界的等待行为。
- `model-protocol-adapters`: 流式协议必须把上游终止和取消映射为稳定的 Core 事件。
- `nexum-run-lifecycle`: 模型流终止后运行必须收敛到唯一的 completed、failed、cancelled 或 timeout 终态。

## Impact

- 影响 `packages/nexum-integrations/src/chat-completions.ts` 及其测试。
- 影响 `packages/nexum-integrations/src/model-adapters/responses.ts` 的取消和流终止一致性。
- 影响 `packages/nexum-core` 的模型超时默认配置和运行生命周期测试。
- 可能影响 `packages/nexum-test/src/dev.ts` 的开发运行时默认超时配置。
- 不修改公共模型协议字段，不新增 Provider SDK 依赖，不改变凭据存储方式。
