# 你的插件又拖垮主流程了？——Nexum 插件体系的"不粘锅"哲学

> 几乎每个做平台的团队都会走到这一步：主体功能稳了，想让第三方（或隔壁组）往里塞扩展，于是有了"插件"。半年后复盘，发现插件没带来生态，先带来了故障。本文聊聊 Nexum-AI 的插件体系是怎么设计来避坑的，以及你怎么四步接入一个自己的插件。

## 一、插件体系是怎么变成灾难现场的

插件本身是个好东西，坏的是三种经典死法：

**死法一：启动陪等。** 服务启动时要加载注册表里的所有插件，其中有一个连了外部配置中心、响应慢了两秒——好了，全员陪等。插件越多，启动越慢，最后没人敢数启动日志里有几个 `await plugin.*`。

**死法二：故障传染。** 插件在自己的回调里抛了个异常，如果没做隔离，主流程跟着崩；一个 Hook 写了死循环，整个 Runtime 被拖住。插件本来应该是"可选项"，结果变成了单点。

**死法三：上下文绑架。** 宿主为了插件能区分租户、用户、项目，被迫定义一套固定的上下文结构；插件反过来要求宿主提供它需要的字段。两边耦合越来越紧，最后谁也动不了。

Nexum-AI 的判断很直接：**插件是客人，不是股东。** 客人来了欢迎，但主人家不开席等客人，不替客人背锅，也不允许客人翻冰箱。下面看它怎么把这三件事做成规则。

## 二、四个"不粘锅"原则

### 原则 1：Server 永不等待插件

这是 Nexum 架构约定里最硬的一条：插件异步加载，Server 的处理程序**永远不等待插件激活**——不轮询、不 retry、不把慢插件变成超时或 503。

直接后果是：冷启动的 Location 上，`plugin.list` 返回空或残缺列表是**预期行为**，不是 bug；某个动作因为模型、provider 还没加载而报 not-found，也是预期行为。服务端永远即时应答，速度不由插件决定。

那调用方怎么办？规则写得很清楚：**可用性由调用方保证**。长连接客户端（TUI、桌面端）订阅 `plugin.updated` 事件，插件就绪后刷新；一次性客户端（CLI 命令、SDK 调用）在自己这边等待，比如轮询 `plugin.list` 直到目标出现。等不等、等多久，是每个调用方自己的策略，服务端不替任何人做决定。

### 原则 2：Hook 是观察员，不是参与者

Nexum 的 Hook 协议是 `nexum.plugin-hook.v1`，Session 作用域。Hook 能做的是"看"：接收已经在某个 Session 里发生的 Runtime 事件。它**不能**改事件、不能改模型决策、不能改 Agent 的主运行结果。

这带来一个非常省心的特性：**Hook 异常被隔离**。Hook 失败会记进 Plugin Runtime 诊断，Session 和 Run 保持原有结果，一个 Hook 失败也不会拖垮其他 Hook 或 Agent 运行。插件写崩了？主流程毫无知觉。

### 原则 3：Session 级作用域 + 权限先行

插件激活是 Session 级别的，有完整生命周期：

![Nexum Plugin 生命周期](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a5ac41c1/artifacts/nexum-plugin-article/plugin-lifecycle.png)

两个细节值得注意：激活先经过现有的 `PermissionPort`，被拒就根本不会执行入口模块——插件想挂载能力，先过宿主的安全边界；卸载的顺序也很讲究，**先撤销工具资格，再执行 `unmount` 清理**，不会出现"工具还挂着但插件已经没了"的灰色地带。

### 原则 4：业务语义全归插件，宿主只透传

宿主创建 Session 时传一个 `extensionContext` JSON 对象，Nexum 只负责保存和**原样透传**——不重命名字段、不解释含义、不要求固定的 tenant/user/project 结构。租户怎么定义、token 怎么统计、用量怎么计价，全是产品自己插件的事，Nexum 连"计费"这个词都不认识。

## 三、这四条规则换来了什么

- **启动快且稳**：服务端应答速度永远和插件无关，插件再多也不拖慢冷启动；
- **故障有边界**：Hook 崩了进诊断，插件激活失败走稳定错误码（`NEXUM_PLUGIN_NOT_FOUND`、`NEXUM_PLUGIN_PERMISSION_DENIED`、`NEXUM_PLUGIN_MOUNT_FAILED`……），排障不用翻堆栈猜；
- **职责干净**：分工表一目了然——

| 关注点 | Nexum | 产品插件 |
|---|---|---|
| 发现并校验 Hook 声明 | ✅ | |
| 按 Session 激活和卸载插件 | ✅ | |
| 构造版本化事件信封 | ✅ | |
| 原样透传 extensionContext | ✅ | |
| 定义租户/用户/计费含义 | | ✅ |
| 计算或聚合 token | | ✅ |
| 持久化用量或转发外部系统 | | ✅ |

## 四、怎么用：四步接入一个 Hook 插件

Talk is cheap，上代码。以下全部来自 Nexum 官方接入指南的真实示例。

**第 1 步：在 Manifest 里声明 Hook。** Manifest 只做发现和校验，不会执行入口模块：

```json
{
  "id": "usage",
  "version": "1.0.0",
  "description": "产品用量事件",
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

**第 2 步：入口模块返回 hooks。** 只有插件在某个 Session 里被激活时，`mount` 才会被调用：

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

**第 3 步：创建 Session 时传上下文。** 想传什么结构传什么结构：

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

**第 4 步：消费事件。** 每个事件都是版本化信封，`extensionContext` 就是你传进去的那个对象，原样归还：

```ts
interface NexumPluginHookEvent {
  protocol: "nexum.plugin-hook.v1"
  eventID: string
  eventType: string
  occurredAt: string
  sessionID: string
  runID?: string
  extensionContext: Record<string, unknown>
  data?: Record<string, unknown>
}
```

整条链路画出来就是：

![Hook 插件四步接入](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a5ac41c1/artifacts/nexum-plugin-article/plugin-onboarding.png)

用户侧怎么触发插件？两种方式：显式 `@crm 查询订单 123`，或者自然语言"我的订单为什么还没有收到"由 Runtime 按 Manifest 的 intents/keywords 轻量路由——只有唯一候选才自动激活，多个候选宁可不激活也不瞎猜。

发布前照官方检查清单过一遍：协议版本写对、`scope: "session"`、hooks 与 Manifest 声明一致、上下文是 JSON 兼容对象、下游写入做好幂等（事件可能重复投递）。

## 五、结语：把插件当客人

回到开头的三个死法：启动陪等，被"Server 永不等待"判了死刑；故障传染，被 Hook 隔离挡在门外；上下文绑架，被"原样透传、语义归插件"解了耦。

一句话总结 Nexum 的插件哲学：**插件是客人——主人不等客人到齐才开饭，不替客人背锅，也不许客人翻冰箱。**

如果你也在给系统加扩展能力，欢迎来 [GitHub 上的 Nexum-AI](https://github.com/lvdaxianer/nexum-AI) 看看这套设计的完整实现，顺手点个 **Star**；有想法或者反例，**Issue** 区随时开门——不粘锅到底粘不粘，用过的最有发言权。

---

*下一篇想聊什么？插件的路由与命中机制、权限模型的完整设计，或者 Hook 事件全目录？留言区点菜。*
