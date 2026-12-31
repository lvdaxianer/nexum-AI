# Nexum Core

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Core 是 UI 无关的运行语义层。源码 workspace 名称是 `@nexum/core`，发布入口是 `nexum-ai/core`，包含 Coding Loop、Session、Permission、Question、Context、Skill 以及 Model/Host/Memory Port。

```bash
npm install nexum-ai
```

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```

### Session language profiles

Core 支持 `zh-CN`、`en-US` 和 `ja-JP`，默认 locale 为 `zh-CN`。Application
在创建 Session 时解析并保存一个语言 Prompt Profile；Coding Loop 会在每次
模型调用、继续和恢复前临时注入该 Profile，包含最终回答和用户可见
reasoning 摘要的语言约束。Profile 不会写入消息历史，因此不会产生重复的
可见 system message；语言切换也不会改写已经存在的 Session。

语言 Profile 只能约束模型返回给用户的 reasoning 摘要、进度和工具说明，不能
控制供应商不返回的隐藏思维链。代码、命令、路径、API 名称和工具名保持原样。

Core 只定义运行规则和端口，不直接选择数据库、HTTP 框架或 UI。通常由 `nexum-ai/application` 负责组装；需要完全自定义运行时，也可以自行实现 Port 后调用 Core 工厂。`defaultAgentMode` 只为未指定模式的新 Session 提供默认值，`create({ mode })` 可以逐个 Session 覆盖。

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
### Browser Runtime

Browser 能力位于独立的 `BrowserPort` 边界。Core 负责 Session/Page ownership、Observation revision、stale action、显式导航权限、Artifact 引用和有序事件；Playwright、CDP 或远程浏览器只在 Integrations 层实现 `NexumBrowserBackend`。

Browser 调用遵循 `snapshot → action → snapshot`：动作携带 observation ID 与 revision，页面变化后旧引用会被拒绝。截图、DOM、Accessibility 和诊断以 `browser://...` 引用传递，避免将大内容或凭证塞进普通消息；headed/headless 由 Backend descriptor 决定。

主要边界包括模型流式输出、工具与 Host、Session 生命周期、权限决策、反问、上下文压缩、Skill 注册/调用和运行事件。Session 持久化 `plan | build` Agent 模式；Plan 模式只允许读取项目或写入相对路径 `.nexum/plans/`，Core 会在 PermissionPort 之前拒绝其他工具调用。所有工具执行都应经过宿主边界和 Permission；不要在 Surface 中复制 Coding Loop。

仓库内开发：`bun test --cwd packages/nexum-core`、`bun run --cwd packages/nexum-core typecheck`。

Agent Fleet 性能门禁：`bun run --cwd packages/nexum-core perf:fleet`。该命令只使用 FakeAdapter 和隔离内存 Store，输出机器可读的 `PASS(0)`、`FAIL(1)` 或 `INCOMPLETE(2)` 结果，不触碰真实凭证或 Provider。

## 1.4.0 新增与变更能力

- **统一错误契约**：导出 `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` 及 `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（30 个错误码，含 `NEXUM_MODEL_NETWORK_ERROR` 与兜底 `NEXUM_INTERNAL_ERROR`）。诊断字段走白名单，不含凭据、Prompt 或原始堆栈。
- **GoalRun 与监督器**：`decideNexumGoalSupervisor`、`createNexumGoalCriteria`、`replayNexumGoalRun` 支撑持久化 `GoalRun`。通过 `goal.started`、`goal.criteria.frozen`、`goal.evidence.recorded`、`goal.decision` 冻结目标与验收条件，只接纳验证边界的证据；决策包括 `continue`、`recover`、`completed`、`blocked`、`cancelled`、`needs_attention`（默认无进展阈值 3）。只有验证通过、证据非空且全部冻结条件通过才算验收完成。
- **Browser 基础能力**：导出 `createNexumBrowserAdapterRegistry`、`createNexumBrowserBatchScheduler`、`NEXUM_BROWSER_BATCH_DEFAULTS`。`browser_inspect_batch` 分批执行独立 URL 的 `navigate -> observe`（默认每批 2 项、6 秒、`maxActionsPerBatch` 8、重试 1 次）；状态型操作保持单步并校验 `observationID`/`revision`。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
