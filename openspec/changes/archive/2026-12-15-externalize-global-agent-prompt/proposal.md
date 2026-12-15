# Proposal

## Why

Nexum 当前把完整的默认角色提示词硬编码在 TypeScript 常量中，提示词内容较长时不利于独立编辑、审查和后续迭代。现在将通用 Agent 工作章程外置为文本资源，并在运行时读取，可以让提示词内容与运行逻辑解耦，同时保留现有自定义提示词和重置能力。

## What Changes

- 将通用型 Agent 默认提示词放入仓库内独立的 `.txt` 资源文件。
- 默认角色提示词 Store 在读取默认值时加载该文本资源，并清理资源文件末尾的换行。
- 当文本资源缺失或无法读取时，使用安全的内置兜底提示词，保证 Runtime 仍可工作。
- 自定义角色提示词的持久化、读取、重置和 Session 注入行为保持不变。
- 发布构建将默认提示词文本复制到最终产物，使打包后的 Runtime 仍能读取它。
- 增加覆盖文本资源内容、默认读取、资源异常兜底和发布资源存在性的测试或验证。

## Capabilities

### New Capabilities

### Modified Capabilities

- `default-role-prompt`: 默认角色提示词的来源改为可读取的文本资源，并定义资源异常时的兜底行为。

## Impact

- 影响 `packages/nexum-core` 的默认提示词契约和 `packages/nexum-persistence` 的 Store 实现。
- 影响发布构建脚本以及发布产物中的默认提示词资源。
- 不新增 HTTP API，不改变 Protocol、Client 或自定义提示词的数据格式。
