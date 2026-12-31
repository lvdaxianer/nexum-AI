# `nexum-ai/server`

[English](nexum-server.md) · 简体中文 · [日本語](nexum-server.ja-JP.md) · [한국어](nexum-server.ko-KR.md) · [Español](nexum-server.es.md) · [Português (Brasil)](nexum-server.pt-BR.md) · [繁體中文](nexum-server.zh-TW.md)

源码模块：`@nexum/server`。用户安装唯一公共包 `nexum-ai` 后，从 `nexum-ai/server` 导入 HTTP/SSE Server。

状态：现状基线

权威来源：[`packages/nexum-server/src/index.ts`](../../packages/nexum-server/src/index.ts)、[`packages/nexum-server/src/main.ts`](../../packages/nexum-server/src/main.ts)、[`packages/nexum-server/README.md`](../../packages/nexum-server/README.md)

最后核对：2026-11-24

## 职责

`@nexum/server` 是 Nexum 的 HTTP/SSE 入口和运行时组装层。它负责路由、JSON Envelope、SSE 投递、Session 编排、模型与角色提示配置入口，以及将 Application/Core 能力暴露为公共 Protocol API。

Server 不拥有 Core 的工具和权限决策，也不把 UI 规则下沉到 HTTP 控制器。UI 交互约定见 [`docs/ui/interaction-protocol.md`](../ui/interaction-protocol.zh-CN.md)，路由契约见 [`apis/nexum.md`](../../apis/nexum.zh-CN.md)。

## 公开 API

入口 [`src/index.ts`](../../packages/nexum-server/src/index.ts) 导出 `startNexumServer(options)` 和 `NexumServer` 句柄。

```ts
import { startNexumServer } from "nexum-ai/server"

const server = await startNexumServer({
  hostname: "127.0.0.1",
  port: 4097,
})

await server.stop()
```

实际选项以 `src/index.ts` 的导出类型为准；公共 HTTP 行为以 API 文档为准，不应从示例推断未公开的部署配置。

### `startNexumServer(options?)`

| 参数              | 类型                   | 必填 | 说明                                                       |
| ----------------- | ---------------------- | ---- | ---------------------------------------------------------- |
| `runtime`         | `NexumDefaultRuntime`  | 否   | 使用已经组合好的 Runtime；省略时由 Server 创建默认 Runtime |
| `hostname`        | `string`               | 否   | HTTP 监听地址                                              |
| `port`            | `number`               | 否   | HTTP 监听端口                                              |
| `authToken`       | `string`               | 否   | 非回环部署时使用的 Bearer Token                            |
| `rolePromptStore` | `NexumRolePromptStore` | 否   | 自定义角色提示词存储                                       |
| `rolePromptFile`  | `string`               | 否   | 角色提示词文件路径                                         |

返回 `NexumServer`，常用成员是 `url` 和 `stop()`。Server 负责把 Runtime 暴露为 HTTP/SSE；Session、Prompt、事件和权限的请求参数请查阅 [Session 能力](../capabilities/session.zh-CN.md) 与 [Runtime API](../../apis/nexum.zh-CN.md)。

## 路由与运行时能力

| 能力                   | Server 行为                                | 相关文档                                                                                   |
| ---------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Health/Capabilities    | 返回协议身份、能力清单和可用事件           | [`apis/nexum.md`](../../apis/nexum.zh-CN.md)                                                     |
| Model/Role Prompt      | 读写运行时配置并提供探测入口               | [`docs/capabilities/model-runtime.md`](../capabilities/model-runtime.zh-CN.md)                   |
| Session                | 创建、列出、更新、删除和读取状态/历史      | [`docs/capabilities/session.md`](../capabilities/session.zh-CN.md)                               |
| Prompt/Continue/Cancel | 驱动一次运行、恢复或取消                   | [`docs/capabilities/session.md`](../capabilities/session.zh-CN.md)                               |
| Events                 | 将事件按序列以 SSE 投递                    | [`docs/capabilities/events.md`](../capabilities/events.zh-CN.md)                                 |
| Permission/Question    | 暴露待处理项和回复入口                     | [`docs/ui/permission.md`](../ui/permission.zh-CN.md)、[`docs/ui/question.md`](../ui/question.zh-CN.md) |
| Skill                  | 提供全局发现、详情、注册、刷新、校验、注销，以及按 Session 查询/启用/停用 | [`docs/capabilities/skills.md`](../capabilities/skills.zh-CN.md)                                 |

Session Skill 路由只作用于路径中的目标 Session；传入 `name + path` 时服务端会先复制到
`<skillRoot>/.nexum/sessions/<sessionID>/skills/<skillID>`：

```text
GET    /api/nexum/session/{sessionID}/skills
POST   /api/nexum/session/{sessionID}/skills
PUT    /api/nexum/session/{sessionID}/skills/{skillID}
PATCH  /api/nexum/session/{sessionID}/skills/{skillID}
DELETE /api/nexum/session/{sessionID}/skills/{skillID}
```

启用接口复用 Application 的 `skill.use` 权限边界，并返回安全的 Skill
摘要和 binding 状态。Server 不返回 Skill 原文或凭据。Session binding 不是
全局注册：删除一个 Session 只删除它的 binding，不影响其他 Session 使用
全局 Skill。`POST` 和创建 Session 的 `sessionSkills` 元素必须提供 `name`，
`path` 可选；`PUT` 只启用全局 Skill，`PATCH` 原子更新
私有源，`DELETE` 删除私有源和 binding。

请求和响应必须符合 [`@nexum/protocol`](nexum-protocol.zh-CN.md) 的 Envelope 和事件类型。插件或运行时能力尚未加载时，Server 返回当前已加载结果；Client 负责在需要时刷新或重试发现，不应让 Server 等待插件激活。

## 数据与安全边界

参考 `src/main.ts` 使用 JSON 文件保存 Session 和模型配置。默认数据位于 `.nexum-ai/`，可用 `NEXUM_DATA_DIR`、`NEXUM_SESSION_FILE`、`NEXUM_MODEL_CONFIG_FILE` 覆盖路径。凭据文件使用 `0600` 权限，Server 不回显凭据。

持久化、恢复和运行时编排分别由 [`@nexum/persistence`](../../packages/nexum-persistence/README.md)、[`@nexum/application`](../../packages/nexum-application/README.md) 和 [`@nexum/core`](../../packages/nexum-core/README.md) 提供；Server 通过端口组装它们，不能把存储细节或策略判断复制到路由层。

## 依赖边界

Server 依赖 Application、Core 和 Protocol，负责向外提供 HTTP/SSE。Client 只能依赖 Protocol；UI 通过 Client 或稳定的 ChatProtocolAdapter 访问 Server。完整依赖方向见 [`docs/architecture/module-boundaries.md`](../architecture/module-boundaries.zh-CN.md)。

## 修改同步清单

- 修改路由或 HTTP 方法：同步 [`apis/nexum.md`](../../apis/nexum.zh-CN.md)、[`@nexum/client`](nexum-client.zh-CN.md) 和路由测试。
- 修改事件投递/恢复：同步 [`docs/capabilities/events.md`](../capabilities/events.zh-CN.md)、[`docs/ui/states.md`](../ui/states.zh-CN.md) 和 SSE 测试。
- 修改 Permission/Question/Skill：同步对应 UI/能力文档、Protocol 模型和 Application 测试。
- 修改公开 Protocol 或 Server HttpApi：同步 Protocol、Client 和 Runtime API 文档，并确认发布入口保持一致。

## 1.4.0 新增与变更能力

- `startNexumServer` 支持为 Runtime 传入 `browser` 配置。Browser 控制路由位于 `/api/experimental/nexum/session/:sessionID/browser`：Session 列表/创建/详情/关闭、Page 创建、`observe`/`action` 与 `artifacts`。未启用 Browser 返回 `503` `NEXUM_BROWSER_UNAVAILABLE`，跨 owner 访问返回 `403` `NEXUM_BROWSER_OWNERSHIP_DENIED`。
- HTTP 错误响应保持 `errorCode`、`message`、`traceId`、`meta.protocolVersion`，并在存在底层异常原因时附加 `toNexumErrorInfo` 生成的 `error`；内部错误标记在序列化前移除。
- 编排执行在 Session SSE 上发布按指纹去重的 `orchestration.task.updated`，终态事件暴露 `continuationAvailable` 供客户端判断是否允许续跑。

[Browser Runtime](../capabilities/browser.zh-CN.md)
