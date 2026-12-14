# Proposal

## Why

当前内部演示环境只有在手动设置环境变量时才启用上下文压缩，旧 Session 可能把很长的历史直接发送给模型，造成首次响应明显延迟。模型等待和压缩阶段的反馈也不够及时，用户会看到空白区域，无法判断系统是在思考、压缩还是没有响应。

## What Changes

- 将内部演示 Runtime 的主动上下文压缩默认开启，默认阈值保持为 3000，仍允许通过环境变量覆盖或关闭。
- 在压缩开始时立即进入运行态，并保留现有的“上下文压缩”执行节点展示。
- 让模型等待阶段立即复用现有的 thinking 状态和思考动画，不再等待首个心跳后才显示。
- 保持现有终态、取消和失败收敛行为，不新增动画样式或重复的状态组件。

## Capabilities

### New Capabilities

- `context-compaction`: 定义默认主动压缩和模型调用前的上下文收敛行为。

### Modified Capabilities

- `chat-surface`: 补充运行开始、压缩和模型等待阶段的即时状态反馈要求。

## Impact

- 影响 `packages/nexum-test` 的默认 Runtime 配置、`packages/nexum-core` 的模型等待事件时机，以及 `packages/nexum-chat-surface` 的运行状态投影。
- 不改变模型协议、Prompt API、已有 thinking 动画样式或持久化数据格式。
