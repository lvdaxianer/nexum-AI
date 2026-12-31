# Nexum Chat Surface

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Chat Surface 是可嵌入的 Solid 聊天组件和 Web Component，发布入口为 `nexum-ai/chat-surface`，样式入口为 `nexum-ai/chat-surface/styles.css`。

```bash
npm install nexum-ai
```

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
## 兼容性与宿主适配

发布包提供编译后的 ESM JavaScript、完整 `.d.ts` 类型声明和独立 CSS
入口，可以直接被 Vite、Webpack、Rollup 等前端项目导入。发布构建会将
Solid JSX 编译为 DOM 代码，并降级到 Chrome 61、Edge 16、Firefox 60 和
Safari 11；浏览器运行时不需要 Bun。

```ts
import type { ChatSurfaceProps } from "nexum-ai/chat-surface"
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

组件只负责聊天界面和协议交互，不负责创建 Runtime 或启动 Server。宿主
可以通过 `client` 指定 HTTP/SSE 地址，也可以通过 `adapter` 注入自己的
`ChatProtocolAdapter`，因此可以适配现有网关、鉴权层或其他传输实现。

组件还支持 `zh-CN`、`en-US`、`ja-JP` 三种 UI 语言、固定 `light`/`dark` 主题、隐藏标题栏、Web Component、CSS 变量
覆盖和窄容器下的两行操作区布局。完整工作台属于仓库内部的
`nexum-test`，不会随 ChatSurface 一起被导入。

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="en-US" theme="light" title="Nexum Chat" showHeader={false} />
}
```

`theme` 可选值为 `"light"` 或 `"dark"`。传入后只固定 ChatSurface 自身的主题，不跟随宿主页面或系统深色模式；不传时使用默认亮色主题。

`locale` 可选值为 `"zh-CN"`、`"en-US"` 或 `"ja-JP"`，默认使用中文。它只控制 ChatSurface 的内置 UI 文案；模型输出、工具名、路径、代码和当前 Session 的 Prompt Profile 不会因 UI 切换被改写。Test Workbench 通过 `PUT /api/experimental/nexum/locale` 修改全局新 Session 语言，已有 Session 会继续使用创建时保存的语言。

`showHeader` 默认值为 `true`。宿主不需要组件自带的标题栏时传入 `showHeader={false}`；这只隐藏顶部标题栏，不会隐藏消息、输入框或底部操作。

### Plugin 模型推理前端协议

ChatSurface 与主 Agent 使用同一条 Session SSE 事件流消费 Plugin 模型事件。前端会原样保留模型提供的推理 `delta`，不会摘要、改写或补造推理内容；当服务端发送 `plugin.model.reasoning.unavailable` 时，不会伪造一段“思考过程”。

前端协议从 `nexum-ai/chat-surface` 公开导出：

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started` 创建临时的 Plugin 状态行；连续的 `plugin.model.reasoning` 按 `invocationID` 原样追加；`plugin.model.completed` 或 `plugin.model.failed` 只结束对应的调用。`ChatItem.pluginID` 和 `ChatItem.pluginInvocationID` 用于标识来源，插件推理直接显示在现有消息时间线中，不新增抽屉或改动页面布局。

`historyPageSize`（Solid `ChatSurface` 属性）用于配置主 Session 历史消息的分页大小，默认值为 `30`，支持 `1`～`100` 的整数。该值会同时用于首次回显、历史刷新、事件恢复和加载更早消息；当历史超过当前页时，组件会在消息顶部显示“加载更多历史消息”按钮，也支持滚动到顶部自动加载，并按同样的大小继续分页。需要使用其他页大小时，可传入例如 `historyPageSize={50}`。子代理 transcript 的回放上限独立保持为每次 `5` 条。

首条 Prompt 的后台名称生成完成后，组件会通过 `onSessionNameChange`
通知宿主更新会话列表；Web Component 会派发
`nexum-chat-session-name-change`，detail 包含 `sessionID`、`name` 和
`updatedAt`。该事件不会作为聊天消息显示。

组件负责历史消息、实时事件、流式输出、Permission、Question、取消/继续和 Skill 展示；Session 创建、模型配置、权限策略和宿主能力仍由应用控制。它通过 `nexum-ai/surface-adapter` 消费协议，不直接依赖 Core 或 Server。

当 Adapter 提供 `setGoalMode` 时，输入栏底部会显示当前 Session 的“目标模式”复选框。开启后，当前 Session 以及它继承目标模式的子代理会自动处理所有 Permission 和结构化 Question；OS/Host/Sandbox 硬边界仍然有效，模型自述完成也必须通过业务 verifier 才能完成 Goal。目标模式按 Session 持久化，新 Session 默认关闭；自定义 Adapter 可将该操作映射到 `PUT /api/nexum/session/{sessionID}/goal-mode`。

### 面向用户的自然语言委派

用户直接对主 Agent 说“请启动一个子代理，负责实现登录页面并补充测试”即可，
不需要输入 `@subagent`。主 Agent 会在 Subagent Runtime 已配置时通过模型 Tool
Calling 选择 `subagent` 或 `subagent_fork`；前者创建独立 child Session，后者
继承当前 Session 历史。Application 负责校验和编排，ChatSurface 只负责展示父级
receipt、右侧子代理列表和 child Session 的只读完整交互过程。

父 Session 派生子代理时，组件用两种方式展示。消息流中按事件时序插入一张内联 receipt 卡片，显示名称、任务预览、运行状态和耗时；后续 `subagent.*` 事件原地更新同一张卡片到终态。子代理目录在宽容器（≥720px）中显示为右侧栏，窄容器中显示为消息区顶部面板；点击任一列表项会从 ChatSurface 右侧打开只读 child Session transcript 抽屉，加载该 child 的完整历史并继续接收实时事件。抽屉只有标题、状态、关闭操作和交互过程，没有输入框、发送入口或概要尾巴；用户任务右对齐，子代理回答、思考、工具调用和工具结果左对齐，执行过程保持 Codex 风格的无卡片背景平面。支持 Esc 或关闭按钮显式收起（点击遮罩或重复选中保持打开，避免误关进行中的子代理），待审批权限仍在抽屉底部提供决定按钮。嵌套子代理按深度缩进。组件只消费父 Session 的 `subagent.*` summary 事件和 child Session 的观察流，child transcript 不会混入父消息流。子代理能力依赖 Adapter 的可选操作 `listSubagents`、`getSubagent`、`promptSubagent` 和 `cancelSubagent`；未提供时面板不显示。

Skill 只有在用户从候选列表中选中后才会被附加。输入框里手动输入的 `@skill` 只是普通文本，不会触发 Skill 激活；普通文本中的说明、示例和 Markdown 也不会被误标记。自定义 Adapter 应将选中的结构化引用随 Prompt 发送：

```ts
await adapter.sendMessage({
  sessionID,
  text: "请执行 @dix-coding-workflow",
  skills: [{
    id: "dix-coding-workflow",
    name: "DIX Coding Workflow",
    mention: { start: 4, end: 24, text: "@dix-coding-workflow" },
  }],
})
```

编辑或删除已选中的 mention 后，组件会自动重定位仍然存在的引用，并移除失效引用。`skills` 是显式激活元数据，不应通过扫描文本自行推断。

也可注册 `<nexum-chat>` Web Component。组件使用 light DOM，宿主可以覆盖 `--nexum-chat-*` CSS 变量；需要完全不同的交互时，实现同一 `ChatProtocolAdapter` 即可替换 Surface。

```html
<nexum-chat session-id="session01" api-base-url="/api" locale="ja-JP" title="Nexum Chat" show-header="false"></nexum-chat>
```

Web Component 的 `locale` 是受控属性。宿主修改它不会重建组件或清空输入，并会触发 `nexum-chat-locale-change` 事件，事件 `detail.locale` 为新值。

组件使用根节点 Container Query 适配嵌入尺寸。宽容器下输入操作保持紧凑排列；窄容器下快捷提示和模型信息位于第一行，上传、宿主扩展和发送等操作位于第二行，操作空间不足时继续换行，不依赖横向裁切。

仓库内开发：`bun test --cwd packages/nexum-chat-surface`、`bun run --cwd packages/nexum-chat-surface typecheck`。

## 1.4.0 新增与变更能力

- **任务进度看板**：消费 `orchestration.task.updated` 的 `progress` 快照，渲染可折叠悬浮面板，包含完成计数、进度条、状态图例、任务状态图标、依赖标题、当前活动与 `failureCode`。没有非空编排计划时，用直接子代理目录和活动状态生成同一视图。
- **确定性合并**：早于当前 `updatedAt` 的快照被忽略；已落盘的任务终态不会被非终态覆盖；计划计数按保护后的任务重算；畸形进度事件只被忽略，不影响聊天主链路。子代理状态（`starting`/`running`、`completed`、`failed`、`cancelled`/`inactive`）映射到统一任务状态。
- **运行结果与错误呈现**：终态区分等待用户输入、等待权限、恢复/检查中、可续跑与不可续跑失败（`continuationAvailable`）、`goal_supervisor` 各状态（`checking_goal`、`needs_attention`、`goal_blocked`）及验收完成（`goalVerified === true`）。不可继续终态冻结任务计时，终态通知去重；结构化 `error` 以安全摘要展示，并修复实时更新时向上滚动闪烁。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
