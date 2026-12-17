# 自定义 Plugin 开发指南

本文说明如何开发一个产品或业务方自定义的 Nexum Plugin，并说明 Node/TypeScript、Java 服务和前端接入层之间的边界。

如果只需要了解协议和运行时能力，请先阅读 [Plugin 能力参考](plugins.md)；如果只需要使用官方需求编排能力，请阅读 [需求编排 Plugin](requirement-orchestration.md)。

## 1. 先确定 Plugin 的归属

Nexum 当前有两类 Plugin，加载方式和维护责任不同：

| 类型 | 适用场景 | 加载方式 | 维护方 |
| --- | --- | --- | --- |
| 自定义 Plugin | 业务系统、企业内部工具、第三方产品能力 | `plugin.json` + 本地 Plugin 根目录扫描 | 产品或业务团队 |
| 官方内置 Plugin | Nexum 自带的通用能力，例如需求编排 | `nexum-ai/requirement-orchestration` subpath + 进程内来源 | Nexum 项目 |

当前的需求编排 Plugin 属于官方内置 Plugin。它位于
`packages/nexum-builtin-plugins/src/requirement-orchestration`，通过
`createRequirementOrchestrationPluginSource()` 注册，不依赖用户 Plugin 目录中的
`plugin.json`，也不应该被复制成业务方的本地 Plugin。

自定义 Plugin 不应使用 `requirement-orchestration` 这个 ID；如果业务需要自己的
需求分析逻辑，应使用独立 ID，并自行声明权限、模型目的和结果格式。

## 2. 能力模型

一个 Plugin 是用户激活的顶层扩展包，可以组合以下能力：

- `skill`：给 Agent 使用的领域规则、操作说明或工具使用约束；
- `function`：挂载到当前 Session 的可调用工具；
- `workflow`：供模型理解的业务流程描述；
- `hook`：观察已经发生的 Runtime 事件；
- `loop-hook`：在 Coding Loop 生命周期边界做分析或返回当前 Run 的临时补丁。

能力只在 Plugin 激活后的当前 Session 生效。Plugin 停用后，工具资格、Hook 和
Loop Hook 都必须从该 Session 的 active scope 中移除。

```text
用户或宿主配置
        ↓
发现 plugin.json / 进程内 Manifest
        ↓
校验 Manifest 摘要
        ↓
按权限激活 Plugin
        ↓
mount(context)
        ↓
Session 内挂载 tools / hooks / loopHooks
        ↓
deactivate → unmount()
```

## 3. 语言无关的 Plugin 契约

Manifest 是发现和安全摘要契约，不执行入口代码。最小结构如下：

```json
{
  "id": "order-assistant",
  "version": "1.0.0",
  "description": "查询订单并辅助处理售后问题",
  "routing": {
    "intents": ["查询订单", "处理售后"],
    "examples": ["帮我查订单状态", "这个订单可以退款吗"],
    "keywords": ["订单", "退款", "售后"]
  },
  "exports": [
    {
      "id": "order.query",
      "kind": "function",
      "description": "查询订单状态"
    },
    {
      "id": "order.audit",
      "kind": "hook",
      "description": "记录订单操作审计事件",
      "protocol": "nexum.plugin-hook.v1",
      "scope": "session",
      "events": ["run.settled"]
    }
  ],
  "permissions": ["order.read", "order.audit"],
  "entry": "./index.ts"
}
```

字段约束：

- `id` 使用小写字母、数字和短横线，例如 `order-assistant`；
- `version` 是 Plugin 自己的版本，不等同于 Nexum Runtime 版本；
- `routing` 只用于轻量命中，不应该放敏感信息或复杂业务规则；
- `exports` 描述入口可能挂载的能力，不能声明不存在的能力；
- `hook` 必须声明 `protocol: "nexum.plugin-hook.v1"`、`scope: "session"` 和事件列表；
- `loop-hook` 只声明 Loop 能力，不使用事件 Hook 的协议字段；
- `permissions` 是产品可审计的权限名，实际是否允许由宿主 Permission 边界决定；
- `entry` 必须是 Plugin 目录内的相对入口，不能是绝对路径，也不能通过 `..` 越界。

## 4. 目录结构

推荐把业务代码、契约和测试分开：

```text
plugins/
└── order-assistant/
    ├── plugin.json
    ├── index.ts              # Nexum 入口，保持薄
    ├── order-service.ts      # 业务服务或远程服务适配器
    ├── schemas.ts            # 输入输出校验
    └── test/
        └── plugin.test.ts
```

入口只负责把 Nexum 生命周期映射到业务服务。数据库、HTTP 客户端、Java
服务调用和重试策略应放在独立模块中，不要在 `mount` 中堆积全部业务逻辑。

## 5. Node / TypeScript：原生自定义 Plugin

当前本地 Plugin Registry 的原生入口是 JavaScript/TypeScript 模块。最小入口如下：

```ts
import type { ToolRequest } from "@nexum/core"

export default {
  async mount(context) {
    return {
      capabilities: ["order.query", "order.audit"],
      tools: [
        {
          definition: {
            name: "order.query",
            description: "查询订单状态",
            parameters: {
              type: "object",
              properties: { orderID: { type: "string" } },
              required: ["orderID"],
            },
          },
          async execute(request: ToolRequest) {
            const orderID = String(request.input.orderID ?? "")
            if (!orderID) return { ok: false, output: "缺少 orderID" }
            return {
              ok: true,
              output: await queryOrder(context.extensionContext, orderID),
            }
          },
        },
      ],
      hooks: [
        {
          id: "order.audit",
          events: ["run.settled"],
          async handle(event) {
            await recordAudit({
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

宿主会为工具名增加 Session 安全命名空间，例如 `plugin__order-assistant__order_query`。
Plugin 不应假设自己的原始工具名会直接暴露给模型。

### 5.1 Loop Hook：分析并返回当前 Run 上下文

Loop Hook 适合分类、补充约束、生成执行建议或构造临时系统消息。它不应该直接
执行工具、创建子 Agent 或修改 canonical history：

```ts
export default {
  async mount(context) {
    return {
      capabilities: ["task-analysis.loop"],
      loopHooks: [
        {
          id: "task-analysis.loop",
          phases: ["prompt.received"],
          async handle(input) {
            if (!input.text?.trim()) return undefined

            const analysis = await context.services.model.complete({
              purpose: "task-analysis",
              messages: [
                { role: "system", content: "分析需求并返回结构化执行建议。" },
                { role: "user", content: input.text },
              ],
              signal: input.signal,
            })

            return {
              runtimeMessages: [{
                role: "system",
                sourceID: "runtime:plugin:task-analysis",
                content: `任务分析结果：${analysis.text}`,
              }],
            }
          },
        },
      ],
      async unmount() {},
    }
  },
}
```

`context.services.model.complete` 是宿主提供的无工具模型端口。模型调用失败时，
宿主隔离该 Loop Hook，并继续主 Loop；自定义 Plugin 仍应让输出可校验、可截断且
可安全降级。

## 6. Java：领域服务与 Plugin Bridge

Java 服务不能直接作为当前本地 Registry 的 `entry`。Registry 会加载目录中的
JavaScript/TypeScript 模块。因此推荐使用两层结构：

```text
Nexum Plugin（Node/TypeScript Bridge）
        ↓ HTTP / RPC
Java Domain Service（Spring Boot 等）
        ↓
数据库、ERP、订单或企业内部系统
```

Java 服务只负责领域能力和业务数据，Bridge 负责 Nexum 的 Manifest、Session
生命周期、权限、工具和 Hook 映射。这样 Java 服务可以独立部署、独立测试，也不会
绕过 Nexum 的 Plugin Runtime 边界。

Java 服务示例：

```java
@RestController
@RequestMapping("/internal/orders")
final class OrderController {
  private final OrderService orders;

  OrderController(OrderService orders) {
    this.orders = orders;
  }

  @GetMapping("/{orderId}")
  OrderStatus get(@PathVariable String orderId,
                  @RequestHeader("X-Nexum-Plugin-Request") String requestId) {
    return orders.query(orderId, requestId);
  }
}

record OrderStatus(String orderId, String status, String updatedAt) {}
```

Node/TypeScript Bridge 只负责把 Nexum 工具输入映射成 Java 服务请求，并把响应
转换成稳定的 Plugin 工具结果：

```ts
async function queryOrder(context: Record<string, unknown>, orderID: string): Promise<string> {
  const tenant = String((context.tenant as { key?: unknown } | undefined)?.key ?? "")
  const response = await fetch(`http://order-service.internal/orders/${encodeURIComponent(orderID)}`, {
    headers: {
      "X-Tenant-Key": tenant,
      "X-Nexum-Plugin-Request": crypto.randomUUID(),
    },
  })
  if (!response.ok) throw new Error(`订单服务返回 ${response.status}`)
  const order = await response.json() as { status?: string; updatedAt?: string }
  return `状态：${order.status ?? "未知"}；更新时间：${order.updatedAt ?? "未知"}`
}
```

生产实现应把服务地址、认证信息和超时配置放在服务端配置中；上面的示例只展示
跨语言契约，不代表可以把内部地址或凭据暴露给浏览器。

Bridge 调用 Java 服务时至少要处理：

- 请求超时和取消信号；
- HTTP 状态码到工具结果的稳定映射；
- 请求 ID、Session ID 和业务审计 ID 的关联；
- 不把访问令牌、数据库密码或完整用户凭据放进 `extensionContext`；
- 对重试安全的查询使用幂等设计，对写操作使用业务幂等键。

Java 侧也可以实现事件消费服务，但事件协议仍然由 Bridge 从 Nexum Hook 转发；
Java 服务不应伪造 `nexum.plugin-hook.v1` 事件或直接写入 Nexum Session history。

## 7. 前端：控制面和 Session 上下文接入

前端不是服务器 Plugin 的入口实现。前端负责展示能力、发起激活请求、传递 Session
上下文和展示诊断；Plugin 的工具执行、Loop Hook 和领域服务调用仍在服务端完成。

```ts
export async function activateOrderPlugin(sessionID: string) {
  const response = await fetch("/api/nexum/plugins/order-assistant/activate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionID, source: "explicit" }),
  })
  if (!response.ok) throw new Error("Plugin 激活失败")
  return response.json()
}

export async function createSession() {
  return client.experimental.nexum.session.create({
    directory: "/workspace/demo",
    extensionContext: {
      tenant: { key: "tenant-a" },
      user: { key: "user-42" },
      surface: "web",
    },
  })
}
```

前端实现应注意：

- 不把 Plugin 的绝对路径、入口源码、权限密钥返回给浏览器；
- 只使用 Server 返回的安全 Manifest 和诊断摘要；
- 将 `sessionID` 绑定到当前用户会话，避免跨 Session 激活或执行工具；
- 展示 `registered`、`active`、`failed`、`disabled` 等状态；
- 对激活失败、Hook 诊断和后端超时提供可恢复反馈，不重复提交不可重试的写操作；
- `extensionContext` 只放业务路由需要的非敏感标识，敏感凭据放在服务端密钥系统。

## 8. 多语言协作边界

推荐按下表拆分职责：

| 层 | 推荐语言 | 负责内容 | 不负责内容 |
| --- | --- | --- | --- |
| Nexum Plugin Bridge | Node/TypeScript | Manifest、mount、工具、Hook、Loop Hook、权限边界 | 复杂领域数据模型的最终所有权 |
| 领域服务 | Java、Go、Python、C# 等 | 业务规则、事务、数据库、企业系统集成 | 绕过 Nexum 激活和 Session 边界 |
| 前端控制面 | TypeScript、React/Vue 等 | Plugin 列表、激活、状态、诊断和上下文提交 | 直接执行服务端工具或读取凭据 |
| 官方内置 Plugin | Nexum workspace 内的 TypeScript | 通用、可复用、随 Nexum 一起发布的能力 | 业务方私有规则和租户数据 |

跨语言通信建议使用明确的 JSON Schema、OpenAPI 或内部 RPC 契约。不要把 Java
对象、前端状态对象或任意模型自然语言直接当成 Plugin Runtime 契约。

## 9. 注册和运行自定义 Plugin

Application 宿主可以从本地 Plugin 根目录发现自定义 Plugin：

```ts
import {
  createEmbeddedRuntime,
  createNexumPluginRegistry,
} from "@nexum/application"

const registry = createNexumPluginRegistry({
  roots: ["/opt/nexum/plugins"],
})

const runtime = createEmbeddedRuntime({
  pluginRegistry: registry,
})
```

若要让自定义 Loop Hook 在每个 Session 进入 Loop 时自动运行，必须由宿主显式配置：

```ts
const runtime = createEmbeddedRuntime({
  pluginRegistry: registry,
  automaticLoopPluginIDs: ["task-analysis"],
})
```

自动激活不是 Plugin 自己推断出来的，也不会让普通工具 Plugin 绕过权限审批。
只把可信、经过审查、确实需要参与 Loop 的 Plugin 放入该列表。

## 10. 测试清单

每个自定义 Plugin 至少应覆盖：

- Manifest 合法、非法 ID、重复导出和 Hook 协议校验；
- `mount` 能返回完整能力，`unmount` 能释放资源；
- 工具输入校验、权限拒绝、超时、取消和下游错误映射；
- Hook 重复事件、下游写入幂等和异常隔离；
- Loop Hook 的空输入、模型失败、非法输出和临时消息不持久化；
- 多 Session 并发时的工具、上下文和权限隔离；
- Java/其他语言服务不可用时，Plugin 能返回稳定错误而不是挂死主 Loop；
- 前端重复点击、网络重试和 Session 切换不会造成跨 Session 操作。

Nexum 内置测试可以参考：

- [`crm-plugin.test.ts`](../../packages/nexum-application/test/crm-plugin.test.ts)
- [`plugin-runtime.test.ts`](../../packages/nexum-application/test/plugin-runtime.test.ts)
- [`requirement-orchestration.test.ts`](../../packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts)

## 11. 发布前检查

发布前确认：

1. Plugin ID 不与 Nexum 官方内置 Plugin 冲突；
2. Manifest 只包含安全摘要，没有路径、令牌或内部网络地址；
3. 每个导出能力都在 `mount` 中有对应实现；
4. 工具调用经过权限和 Session 边界；
5. Loop Hook 只影响当前 Run，不写 canonical history；
6. Java 或其他语言服务通过 Bridge 接入，不直接绕过 Runtime；
7. 前端只消费安全控制面，不保存服务端凭据；
8. 失败、取消、超时和重复请求都有可验证的行为；
9. 文档中的 Manifest、入口代码和实际测试保持一致。
