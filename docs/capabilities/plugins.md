# Plugin 能力

[English](plugins.md) · [简体中文](plugins.zh-CN.md) · [日本語](plugins.ja-JP.md) · [한국어](plugins.ko-KR.md) · [Español](plugins.es.md) · [Português (Brasil)](plugins.pt-BR.md) · [繁體中文](plugins.zh-TW.md)

状态：现状基线
最后核对：2026-12-06

如果你是第一次接入 Plugin 或 Hook，请先阅读[Plugin 接入指南](plugin-integration.md)；
如果要开发自己的 Plugin，请阅读[自定义 Plugin 开发指南](plugin-custom-development.md)。
本页保留完整的能力、控制面和协议参考。

Plugin 是与独立 Skill 平级的顶层扩展包。它可以在一个包里组合 Skill、Function、Workflow、Hook 和 Loop Hook，但用户只通过顶层 `@<plugin-id>` 激活整个包；内部能力不注册为独立的 `@` 目标。Hook 遵循 `nexum.plugin-hook.v1`，用于产品自定义扩展；Loop Hook 用于宿主 Coding Loop 的受控运行时扩展；Nexum 不实现 token 统计、计费或固定业务维度。

Plugin 可以由业务方通过本地 Manifest 自定义，也可以由 Nexum 作为官方内置能力发布。
当前需求编排 Plugin 属于后者，通过 `nexum-ai/requirement-orchestration` 随主包发布，
与业务方自定义 Plugin 的发现和版本管理路径不同。

## 1. 最小 CRM Plugin

可运行 Fixture 位于 [`packages/nexum-application/test/fixtures/crm-plugin`](../../packages/nexum-application/test/fixtures/crm-plugin)。它声明了：

- `customer-support`：内部 Skill；
- `order.query`：查询订单的 Function，并挂载为 Session 工具 `plugin__crm__order_query`；
- `ticket-triage`：客服工单 Workflow 描述；
- `support.audit`：客服操作 Hook 描述。

Manifest 只包含路由和安全摘要所需的信息。入口模块只有在 Plugin 激活后才动态加载。

## 2. 两种命中方式

显式命中：

```text
@crm 查询订单 123
```

这会激活当前 Session 的 `crm`，不会自动查询订单、发送消息或修改业务数据。激活成功后，模型才会看到当前 Session 的 Plugin 工具。

自然语言命中：

```text
我的订单为什么还没有收到
```

Runtime 先使用 Manifest 的 `intents`、`examples` 和 `keywords` 做轻量路由。只有唯一候选才自动激活；多个候选时不激活，继续普通 Agent 流程或请求澄清。显式 `@crm` 优先于自然语言路由。

## 3. Mention 边界

以下形式都不是用户级 Plugin 入口：

```text
@crm/customer-support
@crm/order.query
```

它们不会绕过顶层 Plugin 激活路径。Plugin 内部能力由模型、Router 或已激活 Workflow 选择，并始终保留 `crm` 命名空间和当前 Session 边界。

## 4. 权限和生命周期

Plugin 激活先经过现有 `PermissionPort`，被拒绝时不会执行入口模块，也不会挂载能力。具体 Function 调用仍经过 Tool/Permission 边界。

每个 Session 独立维护 active scope：

```text
registered → activate → active → deactivate
                         └→ failed
```

停用先撤销当前 Session 的 Plugin 工具资格，再执行 Plugin 的 `unmount` 清理函数；失败会通过稳定错误码和 Session EventHub 暴露。生命周期事件包括 `plugin.activated`、`plugin.failed` 和 `plugin.deactivated`。

## 5. Server 控制面

```text
GET  /api/nexum/plugins
GET  /api/nexum/plugins/:id
POST /api/nexum/plugins/:id/activate    { "sessionID": "...", "source": "explicit" }
POST /api/nexum/plugins/:id/deactivate  { "sessionID": "..." }
```

列表和详情只返回安全 Manifest、诊断和 active Session ID，不返回宿主绝对路径、入口代码或凭据。调用方依赖稳定 `errorCode`，包括 `NEXUM_PLUGIN_NOT_FOUND`、`NEXUM_PLUGIN_NOT_READY`、`NEXUM_PLUGIN_PERMISSION_DENIED` 和 `NEXUM_PLUGIN_MOUNT_FAILED`。

## 6. 会话级透明上下文与 Hook 协议

产品在创建 Session 时传入 `extensionContext`。它必须是一个 JSON 对象，Nexum
只负责保存和透传，不把它映射成固定的 `tenantId`、`userId` 或 `projectId`：

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  extensionContext: {
    tenant: { key: "tenant-a" },
    project: { key: "project-a" },
    dimensions: { channel: "internal" },
  },
})
```

Manifest 中的 Hook 导出应声明：

```json
{
  "id": "usage.events",
  "kind": "hook",
  "description": "接收运行事件",
  "protocol": "nexum.plugin-hook.v1",
  "scope": "session",
  "events": ["run.usage", "run.settled"]
}
```

挂载结果中的 Hook 形状为：

```ts
{
  id: "usage.events",
  events: ["run.usage", "run.settled"],
  async handle(event) {
    // event.extensionContext 是创建 Session 时传入的同一个业务对象
    await productMeter.record(event)
  },
}
```

事件对象包含 `protocol`、`eventID`、`eventType`、`sessionID`、
`extensionContext` 和可选的 `data`。Nexum 不读取或改写上下文内容；产品自行
决定如何统计、聚合和持久化。Hook 异常会隔离并进入 Plugin Runtime 诊断，不会
改变 Agent 运行结果。

## 7. Loop Hook：受控的 Loop 生命周期扩展

Loop Hook 是 Plugin 内部能力，不是事件 Hook，也不是 Subagent 创建器。它挂载
在当前 Session 的 Coding Loop 上，由宿主在生命周期边界调用。Plugin 可以使用
宿主提供的无工具模型端口做任务分析，然后返回本轮临时上下文：

```ts
{
  id: "task-analysis",
  phases: ["prompt.received", "before.model"],
  async handle(input) {
    const result = await context.services.model.complete({
      purpose: "task-analysis",
      messages: [
        { role: "system", content: "分析任务，给出执行前的结构化建议" },
        { role: "user", content: input.text ?? "" },
      ],
      signal: input.signal,
    })
    return {
      runtimeMessages: [{ role: "system", content: result.text }],
    }
  },
}
```

支持的生命周期阶段包括：

- `prompt.received` / `prompt.prepared`：用户输入进入 Loop 后、准备模型上下文时；
- `before.model` / `after.model`：模型请求前后；
- `before.tool` / `after.tool`：工具执行前后；
- `before.compaction`：上下文压缩检查前；
- `before.continue`：工具结果、问题回答或输出续写即将进入下一步前；
- `before.terminal`：本轮完成、失败、取消或超时结算前。

Loop Hook 返回的 `runtimeMessages` 只存在于当前运行时上下文，不写入 Session
canonical history；`modelPrompt` 和 `toolRequest` 是当前边界的受控补丁。Hook
失败会记录 `plugin_loop_hook_failed` 诊断并隔离，不阻断主 Loop。Plugin 不能通过
这个端口注册工具、执行工具、直接创建子 Agent 或直接修改 Session 历史。

宿主可以通过 `automaticLoopPluginIDs` 配置哪些 Plugin 在第一次进入 Loop 时自动
激活。自动激活仍然按 Session 隔离，并且只对宿主明确配置的 Plugin 绕过交互式激活
审批；普通 Plugin 的自然语言或显式激活权限不受影响。

## 8. 相关入口

- [事件、SSE 与任务进度](events.md)（外部客户端 SSE 订阅、事件全目录、断线恢复与进度面板；与本文进程内 Hook 互补）
- [自定义 Plugin 开发指南](plugin-custom-development.md)
- [需求编排 Plugin](requirement-orchestration.md)
- [Plugin Runtime OpenSpec（归档）](../../openspec/changes/archive/2026-11-25-plugin-runtime/)
- [Plugin Runtime OpenSpec](../../openspec/changes/plugin-runtime/)
- [Plugin Application Fixture](../../packages/nexum-application/test/crm-plugin.test.ts)
- [Plugin Server API 测试](../../packages/nexum-server/test/plugin-api.test.ts)
- [Nexum HTTP API](../../apis/nexum.md)
