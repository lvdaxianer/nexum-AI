# 你的 Agent 项目，三个月后还敢改吗？——扒一扒 Nexum-AI 的六层"分家"实录

> 先聊个扎心的：几乎每个 Agent 项目，第一版都是"一个脚本走天下"——UI 里直接调模型 SDK，顺手写文件、发 HTTP，权限判断像撒孜然一样散在 prompt 拼接的代码里。demo 那天全员欢呼，三个月后没人敢改。本文就以 Nexum-AI 为例，聊聊它是怎么"分家"的：**为什么分、怎么分、分完爽在哪、以及你具体怎么上手**。放心，全程有代码，不画饼。

## 一、为什么分层：Agent 项目逃不掉的三道坎

我们先诚实地面对一个事实：脚本式写法不是原罪，它甚至是最快的启动方式。问题在于，等你想认真做产品的时候，会先后撞上三道坎。

**第一道坎：换不动。** 想换个模型供应商？全文搜索 SDK 调用，逐处替换。想把存储从文件换成 SQLite？祈祷当初写文件逻辑的人还在职。想把终端界面搬上 Web？恭喜，基本重写。运行语义和"模型 SDK、SQL 语句、HTTP 路由"像面团和水一样揉在一起，根本没有下刀的地方。

**第二道坎：测不了。** 想验证"一次模型调用到底发生了什么"？你会发现这段逻辑和网络传输、UI 渲染缠成了毛线团。没法单独跑一遍 Coding Loop，没法在不开浏览器的情况下断言一次权限审批的生命周期。测试最后退化成一种玄学仪式：端到端跑一遍，盯着屏幕说"看起来是对的"。

**第三道坎：信不过。** 运行结束没有？看最后一段文本像不像结束了——这就是很多系统的"终态判断"。权限审批和提问更是随手写的临时逻辑，服务一重启，谁也不知道刚才卡在哪一步。对一个能自己改文件、能执行 shell 命令的编码智能体来说，这种状态约等于把家门钥匙交给一个你不确定有没有醒来的室友。

Nexum-AI 给出的解法其实一句话就能说完：**凡是"换宿主也依然成立"的运行语义，统统沉到最底层；凡是会变的东西——UI、传输、存储、模型供应商——统统赶到边缘去；中间用一个纯协议包当通用语言。** 至于为什么要这么干，往下看。

## 二、怎么分层：六层，谁都不许越级汇报

![Nexum 多层架构总览](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a9ac2a73/artifacts/nexum-arch-article/nexum-layers.png)

整个系统自上而下六层，铁规矩只有一条：**依赖只允许向下**。任何一层都看不见自己头上的存在——底层对上层一无所知，这才是分层的意义，不然只是分文件夹。

| 层 | 模块 | 管什么 | 坚决不管什么 |
|---|---|---|---|
| ① 呈现层 Surface | `nexum-cli` / `nexum-chat-surface` / `nexum-test` | 终端 REPL、可嵌入聊天组件、跨层验证工作台 | 创建 Session、模型配置、Runtime 决策 |
| ② 协议与绑定层 | `nexum-client` / `nexum-surface-adapter` / `nexum-server` / `nexum-protocol` | HTTP/SSE 编解码、事件订阅、`nexum.runtime.v1` 纯模型 | Core 领域规则、UI 渲染 |
| ③ 运行时层 Runtime | `nexum-application` / `nexum-core` | Runtime Composer、Configured Loop、Session、Coding Loop、权限与提问 | HTTP 细节、模型 SDK、文件系统 |
| ④ 实现层 Adapters | `nexum-persistence-*` / `nexum-integrations` | file / sqlite / postgres 存储，Model / Host / MCP 接入 | Session 编排、展示逻辑 |

### 2.1 三条铁律，谁违反谁请全组喝咖啡

**铁律一：Core 只依赖端口。** `nexum-core` 里是 Coding Loop、Session、Permission、Question、Skill 这些领域对象，对外只开端口（Port）。它不接 UI、不接 HTTP、不碰文件系统，连模型供应商 SDK 的影子都不能有。想换存储、换模型？正确姿势是给端口一个新实现，而不是冲进 Core 改代码。Core 就像一位只按菜谱炒菜、从不自己去菜市场的大厨。

**铁律二：Protocol 是纯模型包。** `nexum-protocol` 定义了 Envelope、消息、交互、事件这些类型，是厂商无关的公共协议 `nexum.runtime.v1`。它不许反向依赖 Core 或 Server；Client 可以依赖 Protocol，但碰 Core 和 Server 一根手指都不行。正是这条约束，让"协议"成了真正的中立语言——大家都能说，但没人能给它塞私货。

**铁律三：Server 只绑定，不创造。** `nexum-server` 的职责就是把 Application 组装好的 Runtime 挂到 HTTP/SSE 上：校验请求、转 JSON、推 SSE、把内部错误翻译成体面的错误响应。它绝不在请求处理里偷摸创建业务实现——Runtime 怎么组装是 Application 的活儿，Server 只是那个"传话的"，不传话的时候不许自作主张。

### 2.2 依赖方向，一目了然版

```text
persistence ────────▶ core
integrations ──────▶ core
application ───────▶ core + persistence + integrations
protocol             纯协议模型（无依赖，独善其身）
client ────────────▶ protocol
server ────────────▶ core + application + protocol
surface-adapter ───▶ client
chat-surface ──────▶ surface-adapter
cli ───────────────▶ surface-adapter + client
```

注意中间那行：protocol 谁也不依赖。这在整张图里是最孤独、也最关键的一格。

### 2.3 说一千道一万，看一次真实调用

分层好不好，不看 PPT，看调用链。一条 Prompt 的完整旅程长这样：

![Prompt 到终态链路](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a9ac2a73/artifacts/nexum-arch-article/nexum-prompt-sequence.png)

**① 提交与受理。** 用户在 Surface 敲下 Prompt，Client 编码成 HTTP 请求送到 Server；Server 验明正身后转交 Application 的 Runtime，最终落进 Core 的 `Session.prompt()`。注意，从这一刻起 HTTP 就退场了——Core 看到的只有领域对象，它甚至不知道"HTTP"这三个字怎么写。

**② 模型推进。** 每一个 step 都是一次显式的 `llm.stream` 调用，从重载的历史接着跑，而不是一个藏在内存里偷偷循环的工具黑盒。模型吐回来的文本、推理、工具调用、权限请求，全部登记造册，落成协议事实并写入持久化——没有"口头传达"，全是字据。

**③ 事件回流与终态。** 事实经 Protocol 打包成带 `eventID` / `sequence` / `occurredAt` 的事件，Server 用 SSE 一路推回去。Client 按 eventID 去重，Surface 按关联 ID 更新卡片；断线了就拿着 Session state 恢复现场，绝不假装 SSE 从没断过。最重要的是终态：`session.completed` / `failed` / `cancelled` 是三个明晃晃的协议事件，UI 只负责照实显示——至于"看文本猜结束"这种巫术，在这里是明令禁止的。

### 2.4 连"问人"这种事，也有正规编制

权限审批和提问，在很多项目里是临时打上去的 if-else 补丁；在 Nexum 里它们是有完整生命周期的协议公民：

![交互暂停与终态](https://cdn.jsdelivr.net/gh/lvdaxianer/nexum-AI@a9ac2a73/artifacts/nexum-arch-article/nexum-interaction-lifecycle.png)

- 交互一发生，就用稳定的 request ID 落进 Interaction Store，同时协议广播 `permission.requested` / `question.request` 事件——先存档，再广播，顺序不能反；
- 用户点了"批准"或提交了回答，Application Broker 会核对 Session、请求 ID 和答案策略，然后把它交回那个还在原地等待的 Runtime，从暂停处接着跑，已经做完的步骤绝不重演；
- 万一服务重启，等待者没了，pending 请求会被打上 orphaned 标签：历史可以围观，但谁也不能把它当活订单继续执行；
- 取消和失败同样走显式事件。每一步都有名有姓，有凭有据。

## 三、能带来什么：四个说得出、量得到的收益

**可替换性——Adapter 自由。** 存储想从内存换文件、换 SQLite、换 Postgres？Core 全程无感，它压根不知道自己脚下换了地基。前端想从终端搬到 Web？呈现层的事。要接一个新的模型供应商？integrations 层加个适配器就行。每一刀都是局部小手术，再也不用全身麻醉。

**可测试性——分层验证终于成立。** Core 的运行语义可以脱离网络和 UI 单测；Server 的传输边界可以脱离业务单测；`nexum-test` 再把多层组合起来做跨层验证。测试金字塔的每一层都踩得到实地，"看起来对"升级为"断言它必须对"。

**可信度——终态和交互都协议化了。** 终态、权限、提问、错误，全都有稳定的事件类型和持久化格式，UI 只是一个诚实的投影。系统在任何时刻的状态都可查询、可恢复、可审计。把家门钥匙交给它，至少你知道它每分每秒在干嘛。

**可演进性——各层并行生长。** 因为协议中立，供应商特有字段永远漏不进 Protocol 和 Core；加新能力（新交互类型、新持久化后端）是"添一个模块"，不是"动一次架构"。不同小组改不同层，合并冲突小得可怜。

## 四、怎么用：从"塞进去就能跑"到"全栈上生产"

讲了半天道理，上手才是正经事。Nexum 把所有模块发在一个包里，按 subpath 导入。下面四个组合由浅入深，总有一款适合你。

### 4.1 进程内嵌入：三分钟让程序长出脑子

你已有自己的 UI 和任务系统，只想在进程里调用 Agent？这个组合连 Server 都不用开：

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"

const runtime = createEmbeddedRuntime()

await runtime.modelConfig.update({
  baseUrl: "https://api.example.com/v1",   // OpenAI 兼容的模型服务地址
  model: "example-model",
  credentialRef: "MODEL_API_KEY",          // 从环境变量读凭据，不硬编码
})
await runtime.rolePrompt.update("你是一个专业的代码助手，回答要简洁并给出可执行建议。")

const session = await runtime.sessionService.create({
  directory: process.cwd(),                // Agent 可以读写的工作目录
  name: "embedded-demo",
})
await runtime.codingLoop.run({
  sessionID: session.sessionID,
  text: "检查当前项目的目录结构并给出摘要",
})
await runtime.close()
```

顺手还能把进程内的 JS 方法注册成模型的 Function Calling，或者挂一个本地 stdio MCP 进程。嵌入形态有的能力，服务形态一个不少——这正是分层给的底气。

### 4.2 换持久化：差别只在工厂函数的名字

嵌入形态默认内存存储，进程一关记忆清零。想落盘？一行搞定，业务代码纹丝不动：

```ts
import { createSqliteRuntime } from "nexum-ai/application"

const runtime = await createSqliteRuntime({
  databasePath: ".nexum-ai/nexum.db",      // Session、消息、事件、配置
})
```

还有 `nexum-persistence-file`（JSON 文件）和 `nexum-persistence-postgres` 随时待命。顺带提醒一个容易混的点：`databasePath` 存的是 Runtime 的数据，`directory` 是 Agent 干活的工作目录——一个存记忆，一个是工地，别搞混。

### 4.3 全栈组合：同一个 Runtime，挂上 HTTP 就是服务

还是刚才那个 Runtime，交给 Server，前端立刻能连：

```ts
import { startNexumServer } from "nexum-ai/server"

const server = await startNexumServer({ runtime, hostname: "127.0.0.1", port: 4097 })
```

前端建 Session、订事件，几行收工：

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  name: "我的第一个 Agent",
})

const state = await client.experimental.nexum.session.state({ sessionID: session.id })
for await (const event of client.experimental.nexum.session.events(
  { sessionID: session.id },
  { afterSequence: state.lastSequence },
)) {
  console.log(event.type, event.data)
}
```

如果你连 UI 都懒得写（这很正常），直接嵌聊天组件：

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

<ChatSurface
  sessionID={sessionID}
  client={{ baseUrl: "http://127.0.0.1:4097" }}
  title="我的 Agent"
/>
```

它会自己加载历史、订阅 SSE、渲染流式文本和工具调用、弹权限卡片、收提问答案、支持取消、断线恢复。你唯一不需要做的，就是解析模型文本来猜"它到底跑完没有"。

### 4.4 想造自己的轮子？每层都留了后门

- 接自家模型服务：实现或注入 `ModelPort`，Core 只认这个端口，别的一概不问；
- 写自己的聊天 UI：Protocol + Client 原样保留，把 ChatSurface 换掉；
- 定制聊天交互：实现 `ChatProtocolAdapter` 契约；
- 接一个新的供应商 Agent：写一个输出 `AgentEvent` 的新 Adapter，但不许往 Protocol 里塞供应商私货——铁律二看着你呢。

## 五、结语：一句话带走

**把协议和领域核心，从一切会过时的细节里剥出来。**

- 为什么分层——为了不再换不动、测不了、信不过；
- 怎么分层——六层单向依赖，Core 只认端口，Protocol 独善其身，Server 只绑定不创造；
- 能带来什么——可替换、可测试、可信、可演进；
- 怎么用——从 `createEmbeddedRuntime` 的一行嵌入，到 SQLite + Server + Client + ChatSurface 的全栈组合，换任何一块都是局部操作。

下次再看到那种"UI 里直连模型 SDK"的脚本时，希望你脑子里能响起一个声音：该分家啦。

## 六、写在最后：来都来了

如果你觉得这套"分家"思路有点意思，欢迎来 [GitHub 上的 Nexum-AI](https://github.com/lvdaxianer/nexum-AI) 逛逛：

- 顺手点个 **Star**，让还在用脚本硬扛的 Agent 项目多一个看到它的机会；
- 有想法、有吐槽，**Issue** 和 **Discussion** 随时开门，吐槽尤其欢迎——铁律可以讨论，咖啡可以众筹；
- 更欢迎直接 **PR**：无论是修文档、补示例，还是给 integrations 层添一位新模型供应商，每一层都留着干净的接缝等你下手。

下一篇想聊什么？插件体系、权限模型，或者怎么给 Nexum 写一个新的 Surface？留言里见分晓。
