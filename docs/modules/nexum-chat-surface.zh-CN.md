# `nexum-ai/chat-surface`

[English](nexum-chat-surface.md) · 简体中文 · [日本語](nexum-chat-surface.ja-JP.md) · [한국어](nexum-chat-surface.ko-KR.md) · [Español](nexum-chat-surface.es.md) · [Português (Brasil)](nexum-chat-surface.pt-BR.md) · [繁體中文](nexum-chat-surface.zh-TW.md)

源码模块：`@nexum/chat-surface`。用户安装唯一公共包 `nexum-ai` 后，从 `nexum-ai/chat-surface` 导入聊天组件。

状态：现状基线

权威来源：[`packages/nexum-chat-surface/src/index.ts`](../../packages/nexum-chat-surface/src/index.ts)、[`packages/nexum-chat-surface/README.md`](../../packages/nexum-chat-surface/README.md)

最后核对：2026-12-06

## 职责

`@nexum/chat-surface` 是可嵌入的 Chat UI。它把 Nexum Session 历史、SSE 事件、流式文本、Permission、Question、取消/继续和 `@skill` 交互投影成 Solid 组件或 Web Component。

宿主只需要提供 `sessionID` 和协议客户端配置。组件不拥有 Session 业务规则、权限策略或工具执行逻辑；这些由 Server/Application/Core 负责。

## 公开 API

入口 [`src/index.ts`](../../packages/nexum-chat-surface/src/index.ts) 导出：

- `ChatSurface`、`ChatSurfaceProps`、`ChatItem`。
- `createChatProtocolAdapter`、`ChatProtocolAdapter`、`ChatProtocolError`（re-export 自 `@nexum/surface-adapter`，保持兼容）。
- `CHAT_PROTOCOL_METHODS`、`ChatProtocolMethod` 及请求/标识类型。
- `CHAT_SURFACE_TAG`、`defineChatSurfaceElement`。
- Permission、Question、Skill、Session、消息和事件类型。

Solid 接入：

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} theme="light" title="Nexum Chat" />
}
```

`theme` 可选值为 `"light"` 或 `"dark"`。显式传入后，组件只使用自身固定主题，不受宿主 `html[data-theme]` 或系统深色模式影响；不传时使用默认亮色主题。

Web Component 接入：

```html
<nexum-chat session-id="session-id" api-base-url="http://127.0.0.1:4097" title="Nexum Chat"></nexum-chat>
```

组件使用 Light DOM，不使用 Shadow DOM。自定义元素准备完成后触发 `nexum-chat-ready`，事件 detail 包含 `sessionID`。

### `ChatSurface` 参数

| 参数        | 类型                  | 必填 | 说明                                      |
| ----------- | --------------------- | ---- | ----------------------------------------- |
| `sessionID` | `string`              | 是   | 要展示和操作的 Session                    |
| `client`    | `NexumClientOptions`  | 否   | Server 地址和传输配置                     |
| `adapter`   | `ChatProtocolAdapter` | 否   | 自定义协议适配器；传入后可替换默认 Client |
| `title`     | `string`              | 否   | 聊天面板标题                              |
| `theme`     | `"light" | "dark"`   | 否   | 强制组件使用浅色或深色主题，不修改宿主全局主题 |

Web Component 使用对应的 `session-id`、`api-base-url` 和 `title` 属性。组件会自动加载 Session 状态、历史和事件；宿主不需要自己复制 Session 事件处理逻辑。

首条 Prompt 触发后，Server 可能通过 SSE 发布 `session.name.updated`。ChatSurface
不会把它显示为聊天内容；可通过 `onSessionNameChange(sessionID, name,
updatedAt)` 同步宿主的会话列表。Web Component 对应派发
`nexum-chat-session-name-change`，事件 detail 包含 `sessionID`、`name` 和
`updatedAt`。

### 切换 Session 并回显

`sessionID` 是响应式的。用户从会话列表中选择另一个 `id` 后，更新传给 `ChatSurface` 的值即可：

```tsx
<ChatSurface sessionID={selectedSessionID()} client={{ baseUrl: "http://127.0.0.1:4097" }} />
```

组件会停止旧 Session 的事件订阅，清空当前投影，然后重新读取新 Session 的 `state` 和 `messages`，最后从对应的事件序号继续订阅 SSE。宿主不需要手动拼接历史，也不应该把 Session 名称代替 `sessionID` 传入。

会话列表和切换的完整示例见[手把手构建一个完整 Agent 应用](../examples/full-stack-chat.zh-CN.md#第-6-步查询和切换已有-session)。

当 Adapter 提供 Session Skill 操作时，Chat Surface 会加载当前 Session 的
binding，并在全局 Skill 列表旁显示启用/停用控制。这个控制只作用于当前
Session，不替代全局 Skill 注册，也不影响显式 `@skill` 自动补全。状态为
`unavailable` 的 binding 会显示状态，并在全局 Skill 恢复可用前由 Runtime
安全跳过。

### 子代理展示

父 Session 派生子代理时，组件用两种方式展示。消息流中按事件时序插入一张
内联 receipt 卡片，显示名称、任务预览、运行状态和耗时；后续 `subagent.*`
事件原地更新同一张卡片到终态，点击卡片通过 `onOpenSubagent` 打开 child
Session。子代理目录在宽容器（≥720px）中显示为右侧栏，窄容器中显示为消息
区顶部面板；点击列表项会从右侧打开只读 child Session transcript，加载该
child 的完整历史并继续接收实时事件。弹框只显示标题、状态、关闭操作和完整
交互过程，没有输入框、发送入口或概要尾巴；用户任务右对齐，子代理回答、思考、
工具调用和工具结果左对齐，执行过程保持无卡片背景平面。仅 Esc 或
关闭按钮可收起，点击遮罩或重复选中同一子代理保持打开，避免误关丢失实时进度；
待审批权限仍在详情底部提供决定按钮。嵌套子代理按深度缩进。
组件只消费父 Session 的 `subagent.*` summary 事件和 child Session 的观察流，
child transcript 不会混入父消息流。

用户不需要输入 `@subagent`。直接对主 Agent 说“请启动一个子代理，负责实现登录
页面并补充测试”即可；如果需要继承当前 Session 上下文，可以说“基于当前会话
fork 一个质量检查子代理”。这两个自然语言请求最终由模型 Tool Calling 选择
`subagent` 或 `subagent_fork`，不是 Application 层的固定关键词匹配。未配置
Subagent Runtime 时，相关工具和子代理面板不可用。

## 协议适配边界

协议适配契约已迁至 [`@nexum/surface-adapter`](nexum-surface-adapter.zh-CN.md)，本包 re-export `ChatProtocolAdapter`、`createChatProtocolAdapter`、`ChatProtocolError` 等符号保持兼容。`ChatProtocolAdapter` 是 UI 与传输之间的稳定边界：默认适配器使用 `@nexum/client`，宿主也可以注入自定义适配器。适配器必须覆盖：

`loadHistory`、`loadState`、`subscribeEvents`、`listSkills`、`sendMessage`、`replyPermission`、`replyQuestion`、`cancelQuestion`、`cancelRun`、`continueRun`。

`loadSessionSkills`、`enableSessionSkill` 和 `disableSessionSkill` 是可选的
宿主操作；默认 Adapter 会把它们映射到 Session Skill HTTP 路由。

`listSubagents`、`getSubagent`、`startSubagent`、`promptSubagent` 和
`cancelSubagent` 是可选的子代理操作；默认 Adapter 映射到子代理 HTTP 路由，
未提供时子代理面板不显示，消息流 receipt 只读。

组件以 `eventID` 去重，通过请求/工具 ID 归并交互卡片，并把 SSE 投影为可渲染的 ChatItem。事件顺序、终态和恢复语义见 [`docs/capabilities/events.md`](../capabilities/events.zh-CN.md)；Question/Permission 行为见 [`docs/ui/question.md`](../ui/question.zh-CN.md) 和 [`docs/ui/permission.md`](../ui/permission.zh-CN.md)。

## 依赖边界

该包依赖 Surface Adapter、Solid、DOMPurify 和 marked（Client 类型经 Surface Adapter 中转）。它可以消费协议类型，但不能依赖 Core、Application 或 Server 内部模块。宿主通过 `@nexum/client` 或自定义 `ChatProtocolAdapter` 接入。

## 修改同步清单

- 修改 ChatProtocol 方法：同步 [`@nexum/surface-adapter`](nexum-surface-adapter.zh-CN.md)、[`apis/nexum.md`](../../apis/nexum.zh-CN.md) 和适配器契约测试。
- 修改事件投影或去重：同步 [`docs/capabilities/events.md`](../capabilities/events.zh-CN.md)、[`docs/ui/states.md`](../ui/states.zh-CN.md) 和投影测试。
- 修改 Permission/Question 控件：同步 [`docs/ui/permission.md`](../ui/permission.zh-CN.md)、[`docs/ui/question.md`](../ui/question.zh-CN.md) 和交互协议文档。

## 1.4.0 新增与变更能力

- **任务进度看板**：消费 `orchestration.task.updated` 的 `progress` 快照，渲染可折叠悬浮面板，包含完成计数、进度条、状态图例、任务状态图标、依赖标题、当前活动与 `failureCode`。没有非空编排计划时，用直接子代理目录和活动状态生成同一视图。
- **确定性合并**：早于当前 `updatedAt` 的快照被忽略；已落盘的任务终态不会被非终态覆盖；计划计数按保护后的任务重算；畸形进度事件只被忽略，不影响聊天主链路。子代理状态（`starting`/`running`、`completed`、`failed`、`cancelled`/`inactive`）映射到统一任务状态。
- **运行结果与错误呈现**：终态区分等待用户输入、等待权限、恢复/检查中、可续跑与不可续跑失败（`continuationAvailable`）、`goal_supervisor` 各状态（`checking_goal`、`needs_attention`、`goal_blocked`）及验收完成（`goalVerified === true`）。不可继续终态冻结任务计时，终态通知去重；结构化 `error` 以安全摘要展示，并修复实时更新时向上滚动闪烁。

[Browser Runtime](../capabilities/browser.zh-CN.md)
