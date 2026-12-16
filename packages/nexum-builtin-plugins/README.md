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

需求编排结果包含目标、约束、交付物、任务依赖、并行建议、风险、待确认信息以及
SubAgent 委派计划。Plugin 本身只调用受限的无工具分析模型，不直接创建执行任务或
调用 SubAgent；它会把委派计划作为当前 Loop 的临时系统消息注入主模型。主模型必须
根据委派依赖分批启动 SubAgent，向每个子代理传递任务范围、依赖、交付物和验收标准，
收集真实结果后再推进依赖委派；超时或无响应时重试一次，仍失败则由主模型接管并记录
原因。这样既保留主模型对执行策略的理解能力，也不会把 SubAgent 调度硬编码在业务
需求文档里。

模型调用失败、返回非法 JSON 或结果依赖关系非法时，Loop Hook 由宿主隔离，主
Coding Loop 继续处理原始用户需求。

## 长任务运行时参数

子代理协调器仍保留 Core 的快速失败默认值，便于单元测试及时发现真正的静默任务。
像需求文档这种会经历多次模型调用、工具调用和权限等待的长任务，宿主应按自己的
运行时特征放宽响应窗口。例如 Workbench 开发服务器默认使用 60 秒响应窗口和 180
次连续无事件窗口（约 3 小时），也可以通过环境变量覆盖：

```bash
NEXUM_TEST_SUBAGENT_RESPONSE_WINDOW_MS=60000 \
NEXUM_TEST_SUBAGENT_MAX_MISSED_ATTEMPTS=180 \
bun run dev
```

该参数只控制“无任何活动时”的失联保护，不会阻止子代理正常完成，也不会改变
需求编排 Plugin 的分析和提示词注入逻辑。

宿主 Runtime 还会在父 Session 进入完成边界前等待其直接子代理收敛；因此主模型即使
忘记显式调用 `subagent_collect`，也不会把仍在执行的委派伪装成已完成任务。子代理
结果随后通过 Runtime settlement 回到父 Session，供下一次继续执行或汇总使用。

## Subpath

```text
@nexum/builtin-plugins/requirement-orchestration
@nexum/builtin-plugins/requirement-orchestration/schema
@nexum/builtin-plugins/requirement-orchestration/types
```
