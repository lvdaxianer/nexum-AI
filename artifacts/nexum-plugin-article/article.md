# 服务器不该给插件当保姆——Nexum 插件体系的四条边界

周五晚上十点，用户敲下 `@crm 查询订单 123`，回车之后整整四秒没有回应。排查到最后，不是模型慢，也不是 CRM 接口慢——是一个没人记得开过的小插件卡在 `mount` 里等配置中心响应，把激活流程堵死了。

这种事故不是插件写砸了，是宿主自己允许插件卡住主流程。

在聊怎么防之前，先把 Plugin 这个词说准。Nexum 里的 Plugin 不是一段代码，而是一个**组合包**：一个包里装 Skill（规则与工具需求）、Function（暴露给模型的工具）、Workflow（工作流描述）、Hook（事件观察者）四样东西。官方最小例子里，`crm` 这一个包就装了客服 Skill、订单查询 Function（挂成工具 `plugin__crm__order_query`）、工单分流 Workflow 和审计 Hook。

而且激活单位是"包"，不是包里的某一项：用户敲 `@crm` 有效，敲 `@crm/order.query` 无效——内部能力不注册成独立的 `@` 目标，由模型、Router 或 Workflow 去挑。

**本文的主张就一句话：插件是客人，宿主是房东——房东不等客人到齐才开门营业，也不让客人碰电闸。**下面四条边界，都是在兑现这句话。

## 边界一：先开店，客人爱什么时候来什么时候来

这条边界在代码上的位置：Server 的 handler 永不调用等待插件激活的逻辑，不重试、不把慢插件变成超时或 503。

具体到接口上：你调 `GET /api/nexum/plugins`，拿到的是安全 Manifest、诊断信息和已激活的 Session ID——**不执行入口代码**，所以返回快，也不泄露宿主绝对路径和凭据。

![Server 先应答后激活](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@76fc2141/artifacts/nexum-plugin-article/plugin-latency.png)
*Manifest 接口立即返回，入口代码只在会话内显式激活时才加载执行。*

那代价呢？代价很直接：**服务端把"插件还没好"这件事甩给了调用方。**还没激活的会话去调插件工具，模型根本看不见这个工具；直接走激活接口而插件没就绪，会撞到稳定错误码 `NEXUM_PLUGIN_NOT_READY`。

你可能会杠：这不是把启动慢的麻烦转嫁给前端了吗？是，转嫁给了调用方，但换来了两件没法替代的事——宿主健康检查永不因为外部插件宕机而失败；插件代码只在真正需要它的会话里跑。冷启动列表为空是文档明写的预期行为，不是 bug。

## 边界二：客人进屋前先过门岗，出门先交钥匙

激活顺序先过 `PermissionPort`：权限被拒，入口模块根本不被执行。激活后的状态与卸载顺序如下：

![Nexum Plugin 生命周期](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a5ac41c1/artifacts/nexum-plugin-article/plugin-lifecycle.png)
*绿色主线是挂载路径，下方黄色与红色分支是审批与失败去向。*

最容易被忽略的是卸载的那半步：**先撤销当前 Session 的插件工具资格，再执行插件自己的 `unmount`。**顺序反过来会出现一个要命的空窗——工具还在模型手里，插件代码却已经清理完了。

## 边界三：Hook 只能看，不能改

如果说工具是"请客人帮忙做事"，Hook 就是"让客人在旁边记笔记"。Hook 协议 `nexum.plugin-hook.v1` 规定：Hook 接收已经发生的事件，不能改事件、不能改模型决策、不能改主运行结果。

配套代码很短：

```ts
async handle(event) {
  await productMeter.record({
    sessionID: event.sessionID,
    context: event.extensionContext,
    data: event.data,
  })
}
```

它蹦了会怎样？写进 Plugin Runtime 诊断，Session 照旧跑完，别的 Hook 也收不到影响——唯一的要求是：下游写入做好幂等，因为事件可能重复投递。

## 边界四：房东不认租客的账本格式

宿主建 Session 时传一个 JSON 对象 `extensionContext`，Nexum 只负责原样透传。不重命名成 `tenantId`，不解释字段，不替你算 token。

放一个具体场景走完整条链，看四条边界怎么一起工作：

你在会话 A 敲 `@crm 我的订单怎么还没到`，租户上下文带着 `{tenant:{key:"tenant-a"}}`。激活先过权限，通过后才动态加载 `index.ts` 的 `mount`。`order.query` 被挂进会话 A 的工具列表，模型调它查订单；同时 `support.audit` 这个 Hook 收到运行事件，里面原封不动带着你的租户对象，业务插件自己决定怎么记审计。

同一个 `crm` 插件，在隔壁会话 B 里可以处于完全未激活状态——B 里的模型看不到 `plugin__crm__order_query`，B 的事件也不会进你这条审计 Hook。等会话 A 结束时先撤工具再 `unmount`。

接入对你而言只有四步，压缩后是这样一张流程图：

![Hook 插件四步接入](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a5ac41c1/artifacts/nexum-plugin-article/plugin-onboarding.png)
*步骤 1-2 是插件自己的事，步骤 3-4 是上下文与事件在宿主间的往返。*

唯一要注意的硬规矩：Manifest 里 `protocol` 写 `nexum.plugin-hook.v1`、`scope` 写 `"session"`，入口返回的 hooks id 和 events 必须和 Manifest 一字不差，不然声明和实现对不上。

## 反方：真能做到完全不沾锅吗？

还有一个边界它没替你守：**如果你的插件是同步慢在 `mount` 里，显式激活接口本身也会被拖住。**Nexum 的承诺是"列表和发现不等插件"，不是"激活永远瞬时返回"。所以生产实践里，激活最好在用户开聊前、显式 `@` 或意图唯一命中时提前触发，别等工具调用那一刻才冷加载。

回到开头那个四秒的等待。问题从来不在那个慢了两秒的插件——在宿主非要在用户面前等它。把顺序倒过来，工具慢了自己进诊断，宿主照常开门。

想翻完整实现和 CRM 可运行 fixture，GitHub 搜 `lvdaxianer/nexum-AI`（掘金读者直接戳 https://github.com/lvdaxianer/nexum-AI ）。觉得这套边界有用，点个 Star；觉得哪条边界太死板，Issue 里聊。
