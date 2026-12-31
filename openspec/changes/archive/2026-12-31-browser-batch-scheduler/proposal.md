# Proposal

## Why

当前 Agent 在执行多页面浏览器巡检时，容易把大量导航、等待和诊断操作拼成一次长 `browser_run_code_unsafe` 调用，超过 MCP 或 Coding Loop 的执行预算。需要由 Runtime 统一控制批次边界，让模型描述目标集合，而不是自行管理超时、重试和失败恢复。

## What Changes

- 在 Core 增加厂商无关的浏览器批处理调度能力。
- 以时间预算、动作预算和最大批次项数限制一次批次的工作量。
- 从单项批次开始，根据实际耗时决定是否继续纳入下一项。
- 为每个批次项记录状态、耗时、尝试次数和稳定错误信息。
- 失败项独立重试，单项失败不得丢弃或阻断其他项。
- 在 Application 层提供面向独立 URL 巡检的高层 Browser Tool。
- 保持点击、填写、登录等依赖页面状态的操作继续使用单步工具。
- 不改变 Playwright、browser-use、Chrome DevTools 等具体 Adapter 的执行职责。

## Capabilities

### New Capabilities

- `browser-batch-inspection`: 为独立浏览器页面巡检提供有界、自适应、可恢复的批处理执行能力。

### Modified Capabilities

- 无。

## Impact

- 影响 `packages/nexum-core` 的浏览器执行端口和测试。
- 影响 `packages/nexum-protocol` 的 Browser Tool 名称契约。
- 影响 `packages/nexum-application` 的 Browser Tool Runtime 与测试。
- 不新增 HTTP API，不修改 Server/Client 生成链路，不引入新的第三方依赖。
