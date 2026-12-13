# Plugin 接入指南

[English](../../capabilities/plugin-integration.md) · [简体中文](../../capabilities/plugin-integration.zh-CN.md) · [日本語](../../capabilities/plugin-integration.ja-JP.md) · [한국어](../../capabilities/plugin-integration.ko-KR.md) · [Español](../../capabilities/plugin-integration.es.md) · [Português (Brasil)](../../capabilities/plugin-integration.pt-BR.md) · [繁體中文](../../capabilities/plugin-integration.zh-TW.md)

这份指南面向希望接入 Plugin，或通过 Plugin Hook 接收 Runtime 事件的产品。
它只介绍最小接入边界：Nexum 提供生命周期、Session 作用域、事件信封和失败隔离；
业务含义和数据存储由产品自己的 Plugin 负责。

## Plugin 是什么？

Plugin 是由产品维护的扩展包。一个 Plugin 可以组合多种能力：

- Skill：Agent 使用的规则和工具需求；
- Function：Plugin 激活后暴露给模型的可调用工具；
- Workflow：产品定义的工作流描述；
- Hook：观察 Runtime 事件的扩展。

用户激活的是整个 Plugin，例如 `@crm`，Plugin 内部的导出项不是独立的激活目标。

## Hook 是什么？

Hook 是观察型扩展。它接收已经在某个 Session 中发生的 Runtime 事件，不能修改事件、
模型决策或 Agent 的主运行结果。

当前 Hook 协议是 `nexum.plugin-hook.v1`，作用域是 Session。它适合承接产品自己的
用量上报、租户/项目聚合、计费、审计、分析，或把事件转发到其他系统。

Nexum 不定义业务维度，也不计算、聚合、计价或持久化 token 消耗。事件数据的业务含义、
存储位置和统计规则，都由产品自己的 Plugin 决定。

## 最小接入流程

接入只需要四步：

1. 在 Plugin Manifest 中声明 Hook 导出；
2. 在 Plugin 入口的 `mount` 中返回 Hook；
3. 创建 Session 时传入一个 JSON 兼容的 `extensionContext` 对象；
4. 在 `handle` 中消费事件并执行产品自己的逻辑。

### 1. 在 Manifest 中声明 Hook

```json
{
  "id": "usage",
  "version": "1.0.0",
  "description": "产品用量事件",
  "routing": {
    "intents": [],
    "examples": [],
    "keywords": []
  },
  "exports": [
    {
      "id": "usage.events",
      "kind": "hook",
      "description": "接收 Runtime 事件",
      "protocol": "nexum.plugin-hook.v1",
      "scope": "session",
      "events": ["run.completed"]
    }
  ],
  "permissions": [],
  "entry": "./index.ts"
}
```

Manifest 是发现和校验契约：它声明 Plugin 订阅哪些事件，但不会执行入口模块。

### 2. 实现入口模块

入口模块返回 `mount` 结果。Hook 的 `id` 和事件名应与 Manifest 中的声明保持一致。

```ts
export default {
  async mount() {
    return {
      capabilities: ["usage.events"],
      hooks: [
        {
          id: "usage.events",
          events: ["run.completed"],
          async handle(event) {
            await productMeter.record({
              sessionID: event.sessionID,
              context: event.extensionContext,
              data: event.data,
            })
          },
        },
      ],
      async unmount() {},
    }
  },
}
```

只有 Plugin 在某个 Session 中激活后，才会调用 `mount`。Plugin 离开该 Session 时，
会调用返回结果中的 `unmount`。

### 3. 传入 Session 上下文

宿主创建 Session 时可以传入一个 JSON 兼容对象：

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  extensionContext: {
    tenant: { key: "tenant-a" },
    user: { key: "user-42" },
    project: { key: "project-a" },
    product: "craft",
  },
})
```

Nexum 会把这个对象原样透传给匹配的 Hook 事件。Nexum 不会重命名字段，不要求固定的
tenant/user/project 结构，也不会解释业务维度。对象应当是 JSON 兼容值，不要放入
Plugin 不应接收的敏感信息。

### 4. 消费事件

每个 Hook 事件都使用版本化事件信封：

```ts
interface NexumPluginHookEvent {
  protocol: "nexum.plugin-hook.v1"
  eventID: string
  eventType: string
  occurredAt: string
  sessionID: string
  runID?: string
  requestId?: string
  traceId?: string
  workflowId?: string
  extensionContext: Record<string, unknown>
  data?: Record<string, unknown>
}
```

对于用量类接入，当 Provider 提供用量时，`data` 可以包含 Provider 报告的用量信息。
Plugin 可以自行记录、聚合、计价或导出这些数据。如果没有用量信息，由 Plugin 决定
标记为不可用还是跳过记录；Nexum 不会估算 token 数量。

## 激活和作用域

Plugin 的激活是 Session 级别的：

```text
registered → activate → active → deactivate
                         └→ failed
```

同一个 Plugin 可以在一个 Session 中激活，同时在另一个 Session 中未激活。Hook 只会
收到它被挂载的那个 Session 的事件。激活仍然经过现有 Permission 边界；如果激活被拒绝，
不会执行入口模块。

## 失败行为

Hook 的执行与 Agent 主运行隔离：

- Hook 失败会记录到 Plugin Runtime 诊断中；
- Session 或 Run 保持原有结果；
- 一个 Hook 失败不会让其他 Hook 或 Agent 运行失败；
- 如果产品侧可能重试或重复投递事件，Hook 下游写入应自行保证幂等。

## 职责边界

| 关注点 | Nexum | 产品 Plugin |
| --- | --- | --- |
| 发现并校验 Hook 声明 | 负责 | 不负责 |
| 按 Session 激活和卸载 Plugin | 负责 | 不负责 |
| 构造版本化事件信封 | 负责 | 不负责 |
| 原样透传 `extensionContext` | 负责 | 不负责 |
| 定义租户、用户、项目或计费含义 | 不负责 | 负责 |
| 计算或聚合 token | 不负责 | 负责 |
| 持久化用量或发送到其他系统 | 不负责 | 负责 |
| 决定缺少用量时如何处理 | 不负责 | 负责 |

## 发布前检查清单

发布 Plugin 前确认：

- Manifest 使用 `protocol: "nexum.plugin-hook.v1"`；
- Hook 声明 `scope: "session"`，并至少订阅一个事件；
- 入口模块返回的 `hooks` 和 `events` 与 Manifest 一致；
- 产品传入一个 JSON 兼容的 `extensionContext` 对象；
- Plugin 不假设 Nexum 理解自己的业务字段；
- 用量聚合和持久化位于 Plugin 或产品服务中；
- Hook 失败不会阻塞 Agent 运行；
- 下游写入具备重复事件处理策略。

完整能力和 HTTP 控制面说明见[Plugin 能力文档](../../capabilities/plugins.md)。可运行示例见
[`packages/nexum-application/test/fixtures/crm-plugin`](../../../packages/nexum-application/test/fixtures/crm-plugin)。
