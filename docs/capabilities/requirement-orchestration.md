# 需求编排 Plugin

需求编排 Plugin 是 Nexum 的官方内置 Loop Plugin，用来处理复杂、多模块、
多交付物或具有依赖关系的用户需求。

它只负责理解和编排，不负责执行。Plugin 不创建任务记录、不执行工具、不管理
SubAgent，也不接管 Coding Loop。它通过宿主提供的无工具模型生成分析结果，再
将结果作为当前 Run 的临时系统上下文交给主模型。

## 接入

通过 subpath 引入 Plugin：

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

`automaticLoopPluginIDs` 是显式配置，不配置时 Plugin 不会自动运行。自动激活仍然
按 Session 隔离。

## 生命周期

当前版本只使用 `prompt.received`：

```text
用户输入
  ↓
prompt.received
  ↓
需求编排模型调用
  ↓
结构化结果校验
  ↓
格式化 executionPrompt
  ↓
主 Coding Loop 模型调用
```

分析结果返回为：

```ts
{
  runtimeMessages: [{
    role: "system",
    sourceID: "runtime:plugin:requirement-orchestration",
    content: "...",
  }],
}
```

运行时消息只存在于当前 Run，不写入 canonical history。新的 Run 会重新进行
需求分析，避免上一轮分析污染下一轮用户输入。

## 结构化结果

结果包括：

- `shouldDecompose`：模型判断是否值得拆解；
- `complexity`：低、中或高复杂度；
- `goals`：核心目标；
- `constraints`：约束条件；
- `assumptions`：分析假设；
- `deliverables`：交付物；
- `tasks`：建议任务、依赖、输入、输出和验收标准；
- `risks`：风险；
- `missingInformation`：待确认信息；
- `executionPrompt`：给主模型的执行建议。

`tasks` 是建议，不代表系统已经创建了执行任务。主模型可以直接完成简单需求，
也可以根据编排结果自行选择是否采用更复杂的执行方式。

## 故障降级

以下情况不会阻塞主 Loop：

- 模型调用失败或超时；
- 模型输出不是合法 JSON；
- 结果缺少必填字段；
- 任务 ID 重复；
- 任务依赖不存在；
- 任务依赖形成循环。

宿主记录 Plugin Runtime 诊断，并继续处理原始用户 Prompt。
