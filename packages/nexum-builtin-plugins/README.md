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
import { createRequirementOrchestrationPluginSource } from "nexum-ai/requirement-orchestration"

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
调用 SubAgent；它把经过校验的 `orchestrationPlan` 交给 Runtime。Runtime 负责按
Task/Dispatch 生命周期创建子代理、限制并发、校验 `WorkerDone` 身份、记录验收证据，
并在每个子任务结算后通过可重放 Outbox 唤醒父 Session。父模型回合结束不代表目标
完成，未满足完成屏障时不能提前结束；父任务可以结束一个回合，但子任务结算后会被
Runtime 自动唤醒继续工作，不需要用户再次发送消息。

复杂计划默认使用隔离 workspace。子代理完成后 workspace 保持 `review-ready`，不会
自动合并到父分支；只有显式 `integrate` 或 `cleanup` 生命周期动作才会改变 workspace。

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

## Public subpath

```text
nexum-ai/requirement-orchestration
```

`@nexum/builtin-plugins/*` 仅是仓库内的 workspace 实现路径，不是用户需要单独安装的公共包。
