# Nexum Server

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Server 把已组合的 Runtime 暴露为 HTTP/SSE 服务，发布入口为 `nexum-ai/server`。

```bash
npm install nexum-ai
```

```ts
import { createSqliteRuntime } from "nexum-ai/application"
import { startNexumServer } from "nexum-ai/server"

const runtime = await createSqliteRuntime({ databasePath: ".nexum-ai/nexum.db" })
const server = await startNexumServer({ runtime, port: 4097 })
console.log(server.url)
```

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.xlsx、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、XLSX、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。XLSX 会按工作表在本地解析并建立索引，供有界搜索和读取；ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
Server 负责路由、JSON Envelope、错误边界、SSE 事件投递和 Session 控制面；运行语义由注入的 Application/Core 决定。客户端使用 `nexum-ai/client`，UI 使用 `nexum-ai/surface-adapter` 或其他 Surface。

运行约束：生产环境应把数据库和凭据目录放在 release 目录之外，并配置认证、CORS、Host 和 Permission 策略。Server 不应等待动态插件加载后才响应。

仓库内开发：`bun run --cwd packages/nexum-server dev`、`bun test --cwd packages/nexum-server`、`bun run --cwd packages/nexum-server typecheck`。

## 1.4.0 新增与变更能力

- `startNexumServer` 支持为 Runtime 传入 `browser` 配置。Browser 控制路由位于 `/api/experimental/nexum/session/:sessionID/browser`：Session 列表/创建/详情/关闭、Page 创建、`observe`/`action` 与 `artifacts`。未启用 Browser 返回 `503` `NEXUM_BROWSER_UNAVAILABLE`，跨 owner 访问返回 `403` `NEXUM_BROWSER_OWNERSHIP_DENIED`。
- HTTP 错误响应保持 `errorCode`、`message`、`traceId`、`meta.protocolVersion`，并在存在底层异常原因时附加 `toNexumErrorInfo` 生成的 `error`；内部错误标记在序列化前移除。
- 编排执行在 Session SSE 上发布按指纹去重的 `orchestration.task.updated`，终态事件暴露 `continuationAvailable` 供客户端判断是否允许续跑。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
