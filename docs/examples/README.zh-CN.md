# Nexum 组合案例

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

这些案例按使用目标拆分。每个案例都给出完整的组合关系、可复制的 TypeScript 代码、参数解释和下一步文档入口。

| 案例                                             | 适合谁                         | 组合内容                                           |
| ------------------------------------------------ | ------------------------------ | -------------------------------------------------- |
| [手把手构建完整 Agent 应用](full-stack-chat.zh-CN.md)  | 第一次使用 Nexum 的开发者      | SQLite + Server + Client + Chat Surface            |
| [在应用内嵌入 Agent](embedded-runtime.zh-CN.md)        | 想在自己的程序里直接调用 Agent | Application + Core + 内存 Persistence + Model      |
| [本地文件持久化](local-file-runtime.zh-CN.md)          | 想保存 Session，重启后继续使用 | Application + File Persistence + Model             |
| [SQLite + HTTP/SSE 服务](sqlite-http-runtime.zh-CN.md) | 想让 Web、桌面端或其他语言接入 | Application + SQLite + Server + Protocol + Client  |
| [接入聊天 UI](chat-surface.zh-CN.md)                   | 想快速得到一个可嵌入的聊天界面 | Client + Protocol + Surface Adapter + Chat Surface |
| [Skill Session Tool](session-tool-runtime.zh-CN.md)     | 想让 Skill 挂载懒加载 Tool    | Skill + Application + Provider + Persistence       |

## 怎么选择

- 第一次使用 Nexum，想看完整前后端链路：从[手把手构建完整 Agent 应用](full-stack-chat.zh-CN.md)开始。
- 先验证 Agent 能力：从[应用内嵌 Agent](embedded-runtime.zh-CN.md)开始。
- 需要保存会话：选择[本地文件持久化](local-file-runtime.zh-CN.md)。
- 需要独立服务或多端接入：选择[SQLite + HTTP/SSE 服务](sqlite-http-runtime.zh-CN.md)。
- 已经有 Server，只缺 UI：选择[接入聊天 UI](chat-surface.zh-CN.md)。

## 案例中的公共模块

- [Application](../modules/nexum-application.zh-CN.md)：组合 Runtime、Session 和 Coding Loop。
- [Core](../modules/nexum-core.zh-CN.md)：定义 Model、Tool、Permission、Session 等运行语义。
- [Persistence](../modules/nexum-persistence.zh-CN.md)：保存 Session、消息、事件和配置。
- [Protocol](../modules/nexum-protocol.zh-CN.md)：定义跨进程、跨语言的数据结构和事件。
- [Client](../modules/nexum-client.zh-CN.md)：调用 HTTP API 和订阅 SSE。
- [Server](../modules/nexum-server.zh-CN.md)：将 Runtime 暴露为 HTTP/SSE。
- [Surface Adapter](../modules/nexum-surface-adapter.zh-CN.md)：把协议操作适配给聊天 UI。
- [Chat Surface](../modules/nexum-chat-surface.zh-CN.md)：提供可嵌入的聊天界面。
