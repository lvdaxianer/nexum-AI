# Proposal

## Why

宿主可以把产品特定的 Loop Hook 传给 Runtime，但 Application 组合层没有把该端口暴露在 `NexumRuntimeOptions` 中，也没有在实际 Coding Loop 中调用它。结果是 Craft 的文章分享意图门禁不会在 `prompt.received` 阶段更新，按需分享 Tool 会一直被隐藏。

现在修复可以恢复“只有用户明确要求分享时才向模型暴露分享 Tool”的安全约束，同时保留 Plugin Hook 和现有编排 Hook 的行为。

## What Changes

- 在 `NexumRuntimeOptions` 增加可选的宿主 `loopHooks` 端口。
- 在 Application Runtime 内按宿主 Hook 后 Plugin Hook 的顺序组合两者和现有编排处理，并按 Plugin 消息在前、宿主消息在后的顺序合并 `runtimeMessages`。
- 增加 Runtime 组合层回归测试，验证 `prompt.received` 到动态 Tool 目录的完整链路。
- 完成本地类型检查、测试和构建验证，代码合并回 `develop`。

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `plugin-hook-protocol`: Application Runtime SHALL 接受并执行宿主提供的 Loop Hook，同时保留 Plugin Hook 结果和运行时消息。
- `tool-resolver-chain`: 宿主 Loop Hook 在模型 Tool catalog 解析前执行，使宿主可以根据当前 Prompt 更新动态 Resolver 的 Session 门禁。

## Impact

- 受影响代码：`packages/nexum-application/src/index.ts` 及其 Runtime 测试。
- 发布影响：`nexum-ai` 公共包的 Application 类型声明和运行时实现新增可选配置能力；本次不执行 npm 发布。
- 消费方影响：Craft 现有调用路径将在后续安装包含该修复的发行包后生效；本次不改 Craft 依赖或重启 Runtime。
