# 需求编排 Plugin

需求编排 Plugin 是 Nexum 的官方内置 Loop Plugin，用来处理复杂、多模块、
多交付物或具有依赖关系的用户需求。

它只负责理解和生成结构化计划，不直接执行工具。Runtime 接收并校验计划后，负责
创建和监督 SubAgent、持久化 Run/Task/Dispatch/Outbox 状态，并把结算结果唤醒父
Session。这样 Plugin 可以保持轻量，可靠性由 Runtime 的持久化监督器保证。

## 接入

通过 subpath 引入 Plugin：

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

`automaticLoopPluginIDs` 是显式配置，不配置时 Plugin 不会自动运行。自动激活仍然
按 Session 隔离。

## 生命周期

初始需求使用 `prompt.received`，子任务结算时由 Runtime 自动恢复父 Session：

```text
用户输入
  ↓
prompt.received
  ↓
需求编排模型流式调用（仅初始需求，首个完整合法 JSON 即结算）
  ↓
结构化结果校验
  ↓
格式化 executionPrompt
  ↓
Runtime 提交持久化计划
  ↓
最多 8 个子任务并发执行
  ↓
结算写入 Outbox，自动唤醒父 Session
  ↓
主 Coding Loop 读取原计划并继续调度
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

运行时消息只存在于当前 Run，不写入 canonical history。子任务结算续跑不会再次
调用需求分析模型，也不会创建第二份计划；它读取持久化计划和子任务证据继续推进。
父模型的一次回合可以返回 `idle`/`recovery_waiting`，但只要编排屏障未满足，目标
Run 就不能进入 `completed`。只有所有委派都有终态、交付物和验收证据后，计划才会
进入 `completed`。

## 可靠性语义

- **幂等身份**：每个计划、委派和 Dispatch attempt 都有稳定 ID；迟到或重复回执不会
  覆盖新尝试。
- **父任务唤醒**：子任务先写入 `parent.resume_required` Outbox，再尝试唤醒父
  Session；投递失败会在恢复时重放，不依赖页面保持打开。
- **恢复与取消**：Runtime 启动时恢复未完成计划；取消先进入 `cancelling`，只有所有
  active child 收敛后才进入 `cancelled`。
- **Watchdog**：Runtime 每 30 秒执行一次有界 recovery sweep；lease 只用于发现已经
  不存在的 child，不会因为模型长时间思考而主动打断仍存活的 child。丢失 Dispatch
  会递增 `attempt` 和 `executionEpoch` 后重派；达到 3 次仍无法找到 child 时进入
  `failed/recovery_exhausted`，并通过 Outbox 唤醒父任务。
- **并发屏障**：计划最多同时运行 8 个子任务；后续任务由结算驱动自动调度，不要求
  用户再次发送消息。
- **直接派发兜底**：模型即使绕过结构化计划，同时调用多个 `subagent` 工具，超过并发
  上限的请求也会先持久化为 `queued`，槽位释放后由 Runtime 自动补位，不再返回一次性
  `session_busy` 让任务丢失。
- **状态展示**：Session state 提供安全的编排摘要，包含 Run 状态、已验收 Task 数量、
  active/queued/failed child 数量和更新时间。工作台将 `waiting_children`、`recovering`、
  `cancelling`、`blocked` 与普通 Session 状态区分展示；父回合结束不会清除编排摘要，
  等待期间仍可继续发送 steer。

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

`tasks` 是计划中的可验收工作项。复杂需求的计划会由 Runtime 创建对应的执行记录；
主模型不应重新拆解或在只完成一部分时宣布目标完成。简单需求仍可由 Plugin 返回
`shouldDecompose: false`，直接走普通 Coding Loop。

## 故障降级

以下情况不会阻塞主 Loop：

- 模型调用失败或超时；
- 模型输出不是合法 JSON；
- 结果缺少必填字段；
- 任务 ID 重复；
- 任务依赖不存在；
- 任务依赖形成循环。

宿主记录 Plugin Runtime 诊断，并继续处理原始用户 Prompt。
