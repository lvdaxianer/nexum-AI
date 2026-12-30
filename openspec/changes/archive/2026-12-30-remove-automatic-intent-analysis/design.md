# Design

## Context

默认 Workbench 通过 `packages/nexum-test/src/plugin-config.ts` 注册内置需求编排插件，并把它加入 `automaticLoopPluginIDs`。该插件在主模型前运行独立模型调用，生成结构化意图和编排消息。

## Goals / Non-Goals

**Goals:**

- 让默认 Workbench 的 Prompt 只经过主 Agent 路由。
- 通过配置测试锁定默认插件列表为空，防止未来无意恢复额外调用。
- 保留内置插件包，使需要该能力的调用方可以显式注册。

**Non-Goals:**

- 不删除需求编排插件实现、协议或其独立测试。
- 不修改 Goal 模式、GoalRun 完成验证或权限策略。
- 不改变显式配置了 `automaticLoopPluginIDs` 的运行时行为。

## Decisions

1. **只修改默认 Workbench 注册**：移除 Workbench 对需求编排插件源的默认注册，并令默认自动插件 ID 为空。这样普通问题不再触发额外模型调用，同时保留插件作为可选能力。
2. **用配置层测试作为回归边界**：验证默认 Registry 不包含需求编排插件，且自动插件列表为空。插件自身的显式配置测试继续验证它仍可用。
3. **不增加新的意图判断分支**：主 Agent 负责直接理解普通 Prompt；Goal 只有在现有显式 Goal 或既有编排事实满足条件时才创建。

## Risks / Trade-offs

- [Risk] 默认 Workbench 不再自动为复杂请求生成结构化编排消息 → [Mitigation] 保留插件导出和显式注册路径，复杂任务仍可由 Goal 或调用方配置编排处理。
- [Risk] 依赖默认编排消息的实验流程失去提示 → [Mitigation] 回归测试明确默认行为，发布说明说明默认路由变化。

## Migration Plan

默认配置无需数据迁移。需要编排的调用方将 `createRequirementOrchestrationPluginSource()` 注册到自己的 Plugin Registry，并显式设置 `automaticLoopPluginIDs: ["requirement-orchestration"]`。
