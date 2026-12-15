# @nexum/builtin-plugins

Nexum 官方内置 Plugin 集合。当前提供需求编排 Plugin，并通过 subpath 暴露，
避免宿主加载不需要的 Plugin 实现。

这里的 Plugin 是 Nexum 随运行时发布的内置能力，不是业务方通过 `plugin.json`
安装的自定义 Plugin。要开发业务方自己的 Plugin，请先阅读
[`自定义 Plugin 开发指南`](../../docs/capabilities/plugin-custom-development.md)。

## 与自定义 Plugin 的区别

| 项目 | 官方内置 Plugin | 自定义 Plugin |
| --- | --- | --- |
| 代码位置 | `packages/nexum-builtin-plugins` | 外部 Plugin 根目录 |
| 发现方式 | In-Process Source | `plugin.json` 扫描 |
| 版本管理 | 随 Nexum 发布 | 业务方独立发布 |
| 适用内容 | 通用、跨产品能力 | 企业业务、租户和产品规则 |
| 入口 | package subpath | Manifest `entry` |

需求编排 Plugin 是官方内置能力。它只负责分析复杂需求并向当前 Loop 注入临时
上下文；它不替代业务方 Plugin，也不代表所有业务需求都必须使用它。

## 需求编排 Plugin

```ts
import { createNexumPluginRegistry, createEmbeddedRuntime } from "@nexum/application"
import { createRequirementOrchestrationPluginSource } from "@nexum/builtin-plugins/requirement-orchestration"

const pluginRegistry = createNexumPluginRegistry({
  source: createRequirementOrchestrationPluginSource(),
})

const runtime = createEmbeddedRuntime({
  pluginRegistry,
  automaticLoopPluginIDs: ["requirement-orchestration"],
})
```

Plugin 在 `prompt.received` 阶段调用宿主提供的无工具模型，分析复杂需求并返回
当前 Run 的临时系统消息。该消息不会写入 Session canonical history。

需求编排结果包含目标、约束、交付物、任务依赖、并行建议、风险和待确认信息。
任务只是模型分析结果，不会自动创建执行任务、工具调用或 SubAgent。主模型根据
编排提示词和当前上下文自行决定后续执行策略。

模型调用失败、返回非法 JSON 或结果依赖关系非法时，Loop Hook 由宿主隔离，主
Coding Loop 继续处理原始用户需求。

## Subpath

```text
@nexum/builtin-plugins/requirement-orchestration
@nexum/builtin-plugins/requirement-orchestration/schema
@nexum/builtin-plugins/requirement-orchestration/types
```
