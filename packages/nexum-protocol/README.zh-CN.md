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

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
## Plugin 模型推理协议

`nexum.plugin-model.v1` 规定 Plugin 调用模型时如何暴露 Provider 的真实流。宿主必须把 Provider 返回的非空 reasoning 增量原样发布为 `plugin.model.reasoning`，不能用宿主摘要替代，也不能在 Provider 没有返回 reasoning 时臆造思考过程。

生命周期为 `plugin.model.started`、零个或多个 `plugin.model.reasoning`/`plugin.model.text`，最后是 `plugin.model.completed` 或 `plugin.model.failed`。如果本次没有收到 reasoning 增量，宿主发布 `plugin.model.reasoning.unavailable`，并携带 `reason: "not_returned"`。每个事件都带有 `pluginID` 和 `invocationID`；`runID`、`executionID` 用于关联父级 Loop。

这些事件复用 Session 现有事件流和 SSE 接口。客户端可以把它们和主 Agent 事件放在同一页面中，通过 `plugin.model.*` 类型及 `data.pluginID` 区分，不需要新增传输通道。

仓库内开发：`bun test --cwd packages/nexum-protocol`、`bun run --cwd packages/nexum-protocol typecheck`。

## 1.4.0 新增与变更能力

- `NexumProtocolError` 是不依赖 Core 的公共错误 DTO，包含 `code`、`type`（`NexumProtocolErrorType`）、`message`、`retryable`、`recoverable`、`recoveryAction`、`phase`、`fingerprint`、有界 `diagnostics` 及可选链路 ID。`NexumErrorPayload` 保留 `errorCode`、`message`、`traceId`、`meta` 并新增可选 `error`。
- `NexumRunTerminalEventData` 与 `NexumRunSettledEventData` 携带可选 `error`、`continuationAvailable` 及恢复关联字段；`session.recovery.pending` 支持 `recovery: "goal_supervisor"`。
- `orchestration.task.updated` 对应 `NexumOrchestrationTaskUpdatedEventData`（`planID`、`task`、`progress`），任务状态为 `queued`、`running`、`completed`、`blocked`、`failed`、`cancelled`；同时导出共享 Browser 类型与 `BrowserInspectBatch*` 契约。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
