# Proposal

## Why

当前需求编排 Plugin 会对每一条非空用户输入调用一次编排模型，即使输入只是能力询问或明确的单步操作。这会增加延迟和模型调用成本，也会让简单请求产生不必要的编排推理。

## What Changes

- 为需求编排 Plugin 增加短提示词快速通道。
- 对去除首尾空白后少于 12 个 Unicode 字符、且不包含复杂度或风险信号的输入，跳过编排模型调用并让主 Agent 原路处理。
- 对包含删除、迁移、部署、重构、实现、多模块、并行、权限或数据库等信号的短输入继续执行编排。
- 增加覆盖跳过、阈值边界、关键词覆盖和正常编排路径的测试。

## Capabilities

### New Capabilities

- `requirement-orchestration`: 定义需求编排 Plugin 对用户提示词进行复杂度预判、短请求快速放行和复杂请求编排的行为。

### Modified Capabilities

## Impact

- 影响 `packages/nexum-builtin-plugins` 的需求编排 Loop Hook 和测试。
- 不改变 Plugin 模型输入协议、主 Agent 系统提示词、运行时消息持久化或公开 HTTP API。
- 短请求减少一次 Plugin 模型调用；复杂请求和现有编排结果保持兼容。
