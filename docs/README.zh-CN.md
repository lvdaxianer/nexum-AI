# Nexum 文档中心

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

这里是 Nexum 的唯一文档入口。你不需要先了解源码或模块内部实现，先按自己的目标选择一条路径即可。

## 新手入门

第一次使用 Nexum，建议按这个顺序阅读：

1. [Nexum 是什么](../README.zh-CN.md#nexum-解决什么问题)
2. [Nexum 能做什么](../README.zh-CN.md#能做什么)
3. [第一个 Runtime](../QUICKSTART.zh-CN.md#怎么组合)
4. [模块怎么划分](../README.zh-CN.md#模块怎么划分)
5. [Session 会话使用指南](capabilities/session.zh-CN.md)

先记住五个概念：Runtime 是 Agent 的运行环境，Model 是模型，Tool 是 Agent 可以调用的能力，Session 是一次可恢复的任务，Surface 是用户看到的 Web、CLI 或桌面界面。

## 组合案例

不要从模块表开始拼 Runtime，先选择一个完整案例：[Nexum 组合案例](examples/README.zh-CN.md)。

- [手把手构建一个完整 Agent 应用](examples/full-stack-chat.zh-CN.md)：面向第一次使用 Nexum 的开发者，从 SQLite 后端、HTTP/SSE Server 到 Client 和 Chat Surface 一步完成接入。
- [在应用内嵌入 Agent](examples/embedded-runtime.zh-CN.md)：最简单的进程内组合。
- [本地文件持久化](examples/local-file-runtime.zh-CN.md)：保存 Session，重启后继续使用。
- [SQLite + HTTP/SSE 服务](examples/sqlite-http-runtime.zh-CN.md)：让 Web、桌面端或其他语言接入。
- [接入聊天 UI](examples/chat-surface.zh-CN.md)：把已有 Server 接入可嵌入的聊天界面。

## 按能力使用

| 你想了解什么         | 从这里开始                                                | 你会看到什么                                     |
| -------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| 创建、查询和恢复会话 | [Session 会话](capabilities/session.zh-CN.md)                   | 创建、列表、状态、Prompt、历史、继续、取消和删除 |
| 监听运行过程与任务进度 | [事件、SSE 与任务进度](capabilities/events.zh-CN.md)            | 完整事件目录、SSE 游标与断线恢复、Goal/Orchestration/task 快照组合与进度面板示例 |
| 使用 Subagent 子代理 | [Subagent 使用说明](../QUICKSTART.zh-CN.md#使用-subagent-子代理) | 自然语言委派、独立/Fork 子代理和实时交互过程       |
| 配置角色和模型       | [Model / Runtime](capabilities/model-runtime.zh-CN.md) · [提示词体系与关系矩阵](prompts/README.zh-CN.md) | 模型配置、角色提示词、提示词分层、Runtime 组合和能力探测 |
| 使用模型适配器       | [模型适配器](capabilities/model-adapters.zh-CN.md)              | 内置 Provider、模型 preset、自定义模型和自定义适配器 |
| 处理工具授权         | [Permission](ui/permission.zh-CN.md)                            | pending 请求、策略和用户决定                     |
| 处理 Agent 反问      | [Question](ui/question.zh-CN.md)                                | 结构化问题、选项、回答和取消                     |
| 接入 Skill           | [Skill 能力](capabilities/skills.zh-CN.md)                      | Skill 发现、注册、激活和权限                     |
| 接入 Plugin / Hook   | [Plugin 接入指南](capabilities/plugin-integration.zh-CN.md)      | Plugin 激活、Hook、Session 上下文和产品侧用量统计 |
| 接入 MCP             | [MCP 能力](capabilities/mcp.zh-CN.md)                           | HTTP/stdio Server、工具、资源、Prompt 和授权    |
| 注册本地函数         | [本地函数](capabilities/local-functions.zh-CN.md)                | 进程内 JavaScript Function Calling             |
| 了解上下文和历史     | [Context 与 History](capabilities/context-and-history.zh-CN.md) | 项目上下文、消息历史、压缩和恢复                 |
| 开发自己的 UI        | [UI 交互协议](ui/interaction-protocol.zh-CN.md)                 | Client、状态投影、交互和恢复流程                 |
| 适配样式与主题       | [样式与主题适配](ui/theming.zh-CN.md)                           | 响应式断点、明暗主题、变量覆盖和验证方式         |

## API 参数查询

模块文档中的“公开 API”章节用于查询导入路径、参数、返回值和最小示例：

| 模块            | 公开导入路径                                                                                          | API 文档                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Application     | `nexum-ai/application`                                                                                   | [Application API](modules/nexum-application.zh-CN.md#公开-api)         |
| Core            | `nexum-ai/core`                                                                                          | [Core API](modules/nexum-core.zh-CN.md#公开-api)                       |
| Persistence     | `nexum-ai/persistence`、`nexum-ai/persistence/memory`、`nexum-ai/persistence/file`、`nexum-ai/persistence/sqlite` | [Persistence API](modules/nexum-persistence.zh-CN.md#公开-api)         |
| Integrations    | `nexum-ai/integrations`                                                                                  | [Integrations API](modules/nexum-integrations.zh-CN.md#公开-api)       |
| Protocol        | `nexum-ai/protocol`                                                                                      | [Protocol API](modules/nexum-protocol.zh-CN.md#公开-api)               |
| Client          | `nexum-ai/client`                                                                                        | [Client API](modules/nexum-client.zh-CN.md#公开-api)                   |
| Server          | `nexum-ai/server`                                                                                        | [Server API](modules/nexum-server.zh-CN.md#公开-api)                   |
| Surface Adapter | `nexum-ai/surface-adapter`                                                                               | [Surface Adapter API](modules/nexum-surface-adapter.zh-CN.md#公开-api) |
| Chat Surface    | `nexum-ai/chat-surface`                                                                                  | [Chat Surface API](modules/nexum-chat-surface.zh-CN.md#公开-api)       |
| CLI             | `nexum-ai/cli`                                                                                           | [CLI API](modules/nexum-cli.zh-CN.md#公开-api)                         |

每个 API 参数都应该说明：类型、是否必填、用途、默认值、数据来源、返回值和常见错误。用户安装的是唯一公共包 `nexum-ai`；文档中的 `@nexum/*` 只表示仓库内部源码包，不是独立安装命令。

## 持久化适配器怎么选

Nexum 将 Persistence 契约和具体存储适配器分开，在 Application Runtime 边界选择实现：

| 适配器 | 重启恢复 | 并发与部署 | 存储创建方式 | 推荐场景 |
| --- | --- | --- | --- | --- |
| [Memory](modules/nexum-persistence-memory.zh-CN.md) | 不支持 | 进程内 | 不创建外部存储 | 嵌入调用和快速测试 |
| [File](modules/nexum-persistence-file.zh-CN.md) | 支持 | 单进程/本机 | 首次写入时创建 JSON 文件 | CLI、桌面端和本地工具 |
| [SQLite](modules/nexum-persistence-sqlite.zh-CN.md) | 支持 | 单个 Server 进程，事务化本地存储 | 启动时创建数据库文件和 Schema | 本地 Web/Server 和重启恢复 |
| [PostgreSQL](modules/nexum-persistence-postgres.zh-CN.md) | 计划支持 | 有界连接池，面向多个并发 Session | 启动时通过 migration 创建 `nexum_*` 表 | 生产 Server；当前为实现预览 |

PostgreSQL 由用户准备数据库、schema 和账号，Nexum 在启动时创建和升级自己的表。PostgreSQL 适配器尚未作为公共 subpath 发布，当前文档是实现约定；Runtime 组合完成后再开放正式入口。

## HTTP / SSE 协议

需要从其他语言、Web 前端或自定义客户端接入时，查看 [Nexum Runtime API](../apis/nexum.md)。这里记录完整的 HTTP 方法、URL、请求参数、响应结构、错误码、认证和 SSE 事件。

## 模块选择

| 你的目标                      | 推荐入口                                            |
| ----------------------------- | --------------------------------------------------- |
| 只想在自己的程序里嵌入 Agent  | `nexum-ai/application` + `createEmbeddedRuntime`       |
| 需要本地保存 Session          | `nexum-ai/application` + `createLocalRuntime`          |
| 需要 SQLite 和重启恢复        | `nexum-ai/application` + `createSqliteRuntime`         |
| 需要生产 PostgreSQL 持久化    | [PostgreSQL 适配器文档](modules/nexum-persistence-postgres.zh-CN.md)（实现中） |
| 想提供 HTTP/SSE 服务          | `nexum-ai/server`                                      |
| 想从 Web 或桌面端调用 Runtime | `nexum-ai/client`                                      |
| 想替换模型                    | `nexum-ai/core` 的 `ModelPort` + `nexum-ai/integrations`  |
| 想接入自己的存储              | `nexum-ai/persistence` 的 Store Port                   |
| 想换 UI                       | `nexum-ai/protocol` + `nexum-ai/client` + Surface Adapter |

## 深入架构

- [模块边界](architecture/module-boundaries.zh-CN.md)：每个模块负责什么，以及依赖方向。
- [Runtime 运行流程](architecture/runtime-flow.zh-CN.md)：Prompt 如何进入 Session 并经过 Coding Loop。
- [模块文档索引](modules/README.zh-CN.md)：所有模块的职责、公开入口和使用文档。
- [UI 状态与恢复](ui/states.zh-CN.md)：UI 如何根据状态、历史和事件恢复页面。

## 文档约定

文档分为三种层次：

- 能力文档解释“它是什么、什么时候使用、数据如何流动”；
- 模块文档解释“从哪里导入、参数是什么、如何组合”；
- API 文档解释“HTTP/SSE 请求、响应和错误契约”。

如果只想开始使用，从本页的“新手入门”开始；如果已经知道要调用哪个方法，直接进入“API 参数查询”；如果要做跨语言或自定义 UI 集成，进入 HTTP/SSE 协议。
