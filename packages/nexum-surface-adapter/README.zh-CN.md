# Nexum Surface Adapter

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Surface Adapter 是 UI 与协议之间的稳定边界，发布入口为 `nexum-ai/surface-adapter`。它提供 `ChatProtocolAdapter`、聊天操作和协议错误归一化。

```bash
npm install nexum-ai
```

```ts
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const adapter = createChatProtocolAdapter({ baseUrl: "http://127.0.0.1:4097" })
const history = await adapter.loadHistory({ sessionID })
```

## 文件附件

支持扩展名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支持文本、配置、源码、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 压缩包。ChatSurface 只有在文件不超过 64 KiB 且估算内容不超过 8,000 Token 时才把正文内联；图片继续作为有大小上限的内联多模态附件发送。

更大的文件会上传到 Runtime 管理、按 Session 隔离且与项目 workspace 分离的附件 workspace。上传采用约 8 MiB 的可恢复二进制分块、幂等键、校验和验证和状态轮询。Prompt 只携带附件引用，不携带大段 Base64，也不暴露服务器绝对路径。

模型按需通过有界词法搜索和文件/行范围读取检索资源；结果带来源元数据并受大小上限约束，不会自动把完整文件放入上下文。当前不支持 OCR、RAR、7z、加密压缩包或递归解析嵌套压缩包。
## Authenticated requests

All requests made by the adapter, including permission-policy reads and
updates, use the configured `fetch`. Hosts that require authentication should
inject credentials there and preserve the incoming request options:

```ts
import type { NexumFetch } from "nexum-ai/client"
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const authenticatedFetch: NexumFetch = async (input, init) => {
  const headers = new Headers(init?.headers)
  headers.set("Authorization", `Bearer ${await getAccessToken()}`)

  return globalThis.fetch(input, { ...init, headers })
}

const adapter = createChatProtocolAdapter({
  baseUrl: "https://api.example.com",
  fetch: authenticatedFetch,
})
```

The adapter keeps its default behavior when `fetch` is omitted and falls back
to `globalThis.fetch`. The host-owned fetcher is the standard integration
boundary for access tokens, tenant headers, tracing, retries, and other
transport concerns; it must not replace `init.headers` without merging them.

Chat Surface、CLI、Web 或自定义 UI 可以复用同一 Adapter，不需要知道 Core 的 Store 和执行细节。更换传输或测试宿主时可以注入自定义 `ChatProtocolAdapter`，但应保留 Session、Permission、Question、取消和继续操作语义。

`sendMessage` 的 `skills` 字段只接受调用方明确选中的结构化 Skill 引用；它不会从 `text` 中扫描 `@skill`。因此，普通说明文字可以安全地包含 `@skill`：

```ts
await adapter.sendMessage({
  sessionID,
  text: "这里的 @dix-coding-workflow 只是示例",
  skills: [],
})
```

从候选项选中 Skill 时，调用方应传递 `id`、`name` 以及原始文本中的 UTF-16 `mention.start`、`mention.end` 和 `mention.text`。服务端会校验范围与文本一致性；非法引用会返回 `NEXUM_INVALID_REQUEST`。

仓库内开发：`bun test --cwd packages/nexum-surface-adapter`、`bun run --cwd packages/nexum-surface-adapter typecheck`。
