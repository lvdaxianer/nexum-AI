# 服务器不该给插件当保姆——Nexum 插件体系的四条边界

周五晚上十点，用户敲下 `@crm 查询订单 123`，回车之后四秒没有回应。查到最后，不是模型慢，也不是 CRM 接口慢——是一个插件卡在 `mount` 里等配置中心响应，把激活流程堵死了。

问题不在插件写砸了，在宿主允许插件卡住主流程。

## 先说清：Plugin 是个什么包

Nexum 里的 Plugin 不是单个功能，而是一个组合包。以官方最小例子 `crm` 为例，一个包里装四样东西：

| 包内能力 | 干什么 | 在 `crm` 包里是什么 |
| --- | --- | --- |
| Skill | 规则与工具需求 | `customer-support` 客服规则 |
| Function | 挂成模型可调用的工具 | `order.query` → 工具名 `plugin__crm__order_query` |
| Workflow | 产品定义的工作流 | `ticket-triage` 工单分流 |
| Hook | 观察运行事件的扩展 | `support.audit` 操作审计 |

激活单位是整个包，不是包里的某一项：

- 用户敲 `@crm`：有效，激活整个插件
- 用户敲 `@crm/order.query`：无效，内部导出项不能单独 `@`——用哪个工具由模型、Router 或 Workflow 决定

**本文的主张一句话：插件是客人，宿主是房东——不等客人到齐才营业，也不让客人碰电闸。** 下面四条边界，都是在兑现这句话。

## 边界一：先开店，不等客人

Server 的 handler 永不等待插件激活：不重试，不把慢插件拖成超时或 503。你调 `GET /api/nexum/plugins` 拿到的是安全 Manifest 和诊断信息，接口本身不执行入口代码，所以既快，也不泄露宿主路径和凭据。

![Server 先应答后激活](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@76fc2141/artifacts/nexum-plugin-article/plugin-latency.png)
*Manifest 接口立即返回，入口代码只在会话内显式激活时才加载执行。*

代价也很直白，列出来看比藏着强：

| 维度 | 得到什么 | 付出什么（调用方要处理的） |
| --- | --- | --- |
| 响应速度 | 列表接口毫秒级返回，不受插件数量影响 | 冷启动时列表为空，前端别当成报错 |
| 执行时机 | 插件代码只在需要的会话里加载 | 会话未激活时模型看不见插件工具 |
| 调用反馈 | 错误有稳定错误码 | 未就绪时调用会撞 `NEXUM_PLUGIN_NOT_READY` |

你可能会杠：这不是把启动慢的麻烦推给前端了吗？是，但换来的两件东西没法替代：宿主健康检查永不因插件宕机而红；插件代码不为不需要它的会话买单。

## 边界二：进屋先过门岗，出门先交钥匙

激活先过 `PermissionPort`：权限被拒，入口模块一行代码都不执行。生命周期全貌如下：

![Nexum Plugin 生命周期](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a5ac41c1/artifacts/nexum-plugin-article/plugin-lifecycle.png)
*绿色主线是挂载路径，黄色与红色分支是审批与失败去向。*

最容易写反的是卸载顺序，正确的顺序是三步：

1. 先撤销当前 Session 的插件工具资格
2. 再执行插件自己的 `unmount` 清理函数
3. 失败通过稳定错误码和 Session 事件暴露（`plugin.deactivated`）

顺序反过来的空窗很要命：工具还在模型手里，插件代码却已经清理完了。

## 边界三：Hook 只能看，不能改

工具是"请客人帮忙做事"，Hook 是"让客人在旁边记笔记"。规则就四行：

- 接收已经在某个 Session 发生的运行事件
- 不能改事件、不能改模型决策、不能改 Agent 主运行结果
- 协议固定 `nexum.plugin-hook.v1`，作用域是单个 Session
- 下游写入自己保证幂等——事件可能重复投递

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

它崩了：写进 Plugin Runtime 诊断，Session 照旧跑完，别的 Hook 照常收事件。

## 边界四：房东不认租客的账本格式

`extensionContext` 的处理规则只有四条：

- 宿主建 Session 时传入任意 JSON 兼容对象
- Nexum 原样透传：不重命名成 `tenantId`，不解释字段
- 不替你算 token，也不替你计价、持久化用量
- 禁忌：别把敏感凭据塞进去——它会到 Hook 手里

把四条边界放进一个具体场景走一遍，最清楚：

| 维度 | 会话 A（用户敲了 @crm） | 隔壁会话 B（没激活） |
| --- | --- | --- |
| 激活流程 | 过 PermissionPort → 加载 `index.ts` → `mount` | 未激活，不执行入口 |
| 模型可见工具 | 看到 `plugin__crm__order_query` | 看不到该工具 |
| 上下文透传 | Hook 收到租户 A 的对象 | 不触发这条审计 Hook |
| 会话结束 | 先撤工具，再 `unmount` | 无清理动作 |

查单与记审计并行：模型调工具查订单，`support.audit` 自己记账，互不改写结果。

接入就四步，流程图如下：

![Hook 插件四步接入](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a5ac41c1/artifacts/nexum-plugin-article/plugin-onboarding.png)
*步骤 1-2 是插件自己的事，步骤 3-4 是上下文与事件在宿主间的往返。*

发布前对照这三条硬规矩：

| 检查项 | 要求 |
| --- | --- |
| Manifest 声明 | `protocol` 为 `nexum.plugin-hook.v1`，`scope` 为 `session` |
| 声明与实现 | 入口返回的 hooks `id`、`events` 与 Manifest 完全一致 |
| 上下文格式 | 必须是 JSON 兼容值，不含敏感信息 |

## 反方：真能做到完全不沾锅吗？

有一条边界它没替你守：如果插件同步慢在 `mount` 里，显式激活接口本身也会被拖住。

- Nexum 承诺的是"列表和发现不等插件"，不是"激活瞬时返回"
- 实际做法：在用户开聊前、显式 `@` 提及或意图唯一命中时提前触发激活，别等调工具那一刻才冷加载

回到开头那个四秒的等待。问题从来不在慢了两秒的插件，在宿主非要在用户面前等它。

想翻完整实现和 CRM 可运行 fixture，GitHub 搜 `lvdaxianer/nexum-AI`；非公众号读者也可直接访问 [Nexum-AI 仓库](https://github.com/lvdaxianer/nexum-AI)。觉得这套边界有用，点个 Star；觉得哪条太死板，Issue 里聊。
