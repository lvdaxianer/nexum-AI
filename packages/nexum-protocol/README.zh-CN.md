# Nexum Protocol

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Protocol 是版本化的数据模型和事件契约，发布入口为 `nexum-ai/protocol`。它定义 `nexum.runtime.v1`、JSON Envelope、能力发现、Session、Permission、Question、Skill、事件和 SSE 数据结构。

```bash
npm install nexum-ai
```

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```

Protocol 不依赖 Core、Server 或具体 UI，适合实现其他语言客户端、传输绑定和自定义 Surface。请求响应使用 `data` 与 `meta.protocolVersion`，事件使用序列号和 Session 标识；消费方应按事件事实建投影，不要解析展示文本猜状态。语言控制使用 `NexumLocale` 与 `NexumPromptProfile`，公开 Profile 只包含元数据，不暴露 Core 的内部 system prompt。

全局语言默认为 `zh-CN`，当前支持 `zh-CN`、`en-US`、`ja-JP`。语言更新只影响之后新建的 Session；Session 的 `promptProfile` 是创建时快照，因此恢复旧 Session 时仍保持原语言。

Session Prompt 的 `skills` 字段是显式的结构化 Skill 引用列表。每项包含 `id`、`name` 和原始 Prompt 中的 `mention` 范围；未传 `skills` 或传空数组都表示本次没有 Skill 激活。服务端不会因为普通文本出现 `@skill` 就自动激活。

```json
{
  "text": "请执行 @dix-coding-workflow",
  "skills": [{
    "id": "dix-coding-workflow",
    "name": "DIX Coding Workflow",
    "mention": { "start": 4, "end": 24, "text": "@dix-coding-workflow" }
  }]
}
```

## Plugin 模型推理协议

`nexum.plugin-model.v1` 规定 Plugin 调用模型时如何暴露 Provider 的真实流。宿主必须把 Provider 返回的非空 reasoning 增量原样发布为 `plugin.model.reasoning`，不能用宿主摘要替代，也不能在 Provider 没有返回 reasoning 时臆造思考过程。

生命周期为 `plugin.model.started`、零个或多个 `plugin.model.reasoning`/`plugin.model.text`，最后是 `plugin.model.completed` 或 `plugin.model.failed`。如果本次没有收到 reasoning 增量，宿主发布 `plugin.model.reasoning.unavailable`，并携带 `reason: "not_returned"`。每个事件都带有 `pluginID` 和 `invocationID`；`runID`、`executionID` 用于关联父级 Loop。

这些事件复用 Session 现有事件流和 SSE 接口。客户端可以把它们和主 Agent 事件放在同一页面中，通过 `plugin.model.*` 类型及 `data.pluginID` 区分，不需要新增传输通道。

仓库内开发：`bun test --cwd packages/nexum-protocol`、`bun run --cwd packages/nexum-protocol typecheck`。
