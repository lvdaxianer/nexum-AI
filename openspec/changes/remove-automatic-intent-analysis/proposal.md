# Proposal

## Why

普通问题在主模型之前还会触发一次自动意图分析，导致用户先等待一轮没有必要的模型调用。当前 Goal 模式已经有独立的持久化目标和完成边界，不需要再用隐式分类器决定普通消息是否进入目标流程。

## What Changes

- 移除 Workbench 默认注册和自动执行的需求编排插件。
- 普通 Prompt 直接进入主模型流程，不再产生额外的意图分析模型调用或编排消息。
- 保留需求编排插件包及其显式配置能力，避免影响明确选择该能力的调用方。
- 保留显式 Goal 模式、GoalRun 监督和完成验证逻辑。

## Capabilities

### New Capabilities

- `default-runtime-routing`: 默认运行时直接处理普通 Prompt，不隐式调用意图分类模型。

### Modified Capabilities

无。现有 `requirement-orchestration` 能力仍可由调用方显式启用。

## Impact

- 影响 `packages/nexum-test` 的默认 Workbench Plugin Registry 配置及其测试。
- 不改变 Session、Goal、权限协议或公共 HTTP API。
- 默认普通问答减少一次模型调用和对应等待时间。
