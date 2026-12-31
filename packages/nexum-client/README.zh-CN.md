# Nexum Client

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Client 是基于标准 `fetch` 的 HTTP/SSE 协议客户端，发布入口为 `nexum-ai/client`。它只负责请求编码、Envelope 校验、稳定错误和 SSE 消费，不依赖 Core 或 Server 实现。

```bash
npm install nexum-ai
```

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const capabilities = await client.capabilities()
const locale = await client.experimental.nexum.locale.get()
await client.experimental.nexum.locale.update({ locale: "en-US" })
```

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
Client 通常和 `nexum-ai/server` 配对，也可以被 Web、Desktop、TUI、CLI 或自定义应用直接使用。聊天交互建议再组合 `nexum-ai/surface-adapter`；Client 不创建 Runtime、不执行工具，也不保存服务端 Session。
语言切换通过实验性 locale 接口完成；它只影响之后新建的 Session，已创建 Session 的 Prompt Profile 不会被 Client 侧重写。

运行约束：服务端地址和认证信息由宿主配置；SSE 消费应处理取消、断线和协议错误。

仓库内开发：`bun test --cwd packages/nexum-client`、`bun run --cwd packages/nexum-client typecheck`。

## 1.4.0 新增与变更能力

- HTTP 失败抛出 `NexumClientError`：保留 `code`/`errorCode`、`status`、`traceId`，`error`（`NexumClientErrorDetails`）始终给出规范化的 `code`、`type`、安全 `message` 及可选 `retryable`、`recoverable`、`recoveryAction`、`phase`、`fingerprint` 和脱敏 `diagnostics`；旧响应也会生成安全回退对象。
- `client.experimental.nexum.browser` 提供实验性 Browser 控制：`listSessions`、`createSession`、`getSession`、`closeSession`、`createPage`、`observe`、`act`、`artifacts`，全部按 owner `sessionID` 隔离。服务端未启用 Browser 时返回 `503` 与 `NEXUM_BROWSER_UNAVAILABLE`。

[Browser Runtime](../../docs/capabilities/browser.zh-CN.md)
