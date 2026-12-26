# Nexum 模块文档索引

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

返回[文档中心](../README.zh-CN.md)。如果你还不确定应该选择哪个模块，先阅读文档中心的[模块选择](../README.zh-CN.md#模块选择)。

如果你想先看完整组合，再回到模块细节，先阅读[组合案例目录](../examples/README.zh-CN.md)。

这里同时记录源码模块边界和发布后的使用入口。用户安装的是唯一公共包 `nexum-ai`；`@nexum/*` 只表示仓库内部源码包，不是用户的独立安装包。

## 公共模块

| 源码模块                   | 发布入口                                              | 使用文档                                                       |
| -------------------------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| `nexum-core`               | `nexum-ai/core`                                          | [`nexum-core.md`](nexum-core.zh-CN.md)                             |
| `nexum-protocol`           | `nexum-ai/protocol`                                      | [`nexum-protocol.md`](nexum-protocol.zh-CN.md)                     |
| `nexum-application`        | `nexum-ai/application`                                   | [`nexum-application.md`](nexum-application.zh-CN.md)               |
| Function Calling | `nexum-ai/function-calling` | [Function Calling](nexum-function-calling.zh-CN.md) |
| `nexum-web`                | `nexum-ai/web`                                           | [`nexum-web.md`](nexum-web.zh-CN.md)                               |
| `nexum-persistence`        | `nexum-ai/persistence`                                   | [`nexum-persistence.md`](nexum-persistence.zh-CN.md)               |
| `nexum-persistence-memory` | `nexum-ai/persistence/memory`                            | [`nexum-persistence-memory.md`](nexum-persistence-memory.zh-CN.md) |
| `nexum-persistence-file`   | `nexum-ai/persistence/file`                              | [`nexum-persistence-file.md`](nexum-persistence-file.zh-CN.md)     |
| `nexum-persistence-sqlite` | `nexum-ai/persistence/sqlite`                            | [`nexum-persistence-sqlite.md`](nexum-persistence-sqlite.zh-CN.md) |
| `nexum-persistence-postgres` | `nexum-ai/persistence/postgres`                        | [`nexum-persistence-postgres.md`](nexum-persistence-postgres.zh-CN.md) |
| `nexum-integrations`       | `nexum-ai/integrations`                                  | [`nexum-integrations.md`](nexum-integrations.zh-CN.md)             |
| `nexum-client`             | `nexum-ai/client`                                        | [`nexum-client.md`](nexum-client.zh-CN.md)                         |
| `nexum-server`             | `nexum-ai/server`                                        | [`nexum-server.md`](nexum-server.zh-CN.md)                       |
| `nexum-surface-adapter`    | `nexum-ai/surface-adapter`                               | [`nexum-surface-adapter.md`](nexum-surface-adapter.zh-CN.md)       |
| `nexum-chat-surface`       | `nexum-ai/chat-surface`、`nexum-ai/chat-surface/styles.css` | [`nexum-chat-surface.md`](nexum-chat-surface.zh-CN.md)             |
| `nexum-cli`                | `nexum` binary、`nexum-ai/cli`                           | [`nexum-cli.md`](nexum-cli.zh-CN.md)                               |

## 仓库内部测试模块

| 源码模块         | 边界                     | 使用文档                                   |
| ---------------- | ------------------------ | ------------------------------------------ |
| `nexum-test`     | Test Workbench，不发布 | [`nexum-test.md`](nexum-test.zh-CN.md) |

每个模块文档都应同步职责、使用入口、依赖边界和修改同步清单；HTTP API 以 `apis/nexum.md` 为准，协议类型以 `nexum-ai/protocol` 为准，发布入口与文档的对应关系由仓库发布检查维护。

完整演示工作台记录在[内部 Test Workbench 文档](nexum-test.zh-CN.md)中，它通过 `import` 引入公共 ChatSurface，不是可发布的 `nexum-ai` subpath。
