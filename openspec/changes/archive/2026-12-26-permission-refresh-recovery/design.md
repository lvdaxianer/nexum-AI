# Design

## Context

详见 `proposal.md` 的 Why。当前 Server 已提供按 Session 查询的 interactions 快照，其中 `pending` 表示仍可由当前 Runtime 回复，`recovery_required`/`orphaned`/`expired` 表示不能直接继续。ChatSurface 当前只读取 `/state` 中由内存 Permission Broker/Question Port 返回的列表；同时事件处理会在收到历史 `permission.requested` 或 `question.request` 后立即设置等待态，并异步再次读取 state。两个来源没有统一合并，也没有响应代际保护。

## Goals / Non-Goals

**Goals:**

- 让浏览器刷新和 SSE 重连都能恢复同一个 pending request ID 及其可操作数据。
- 让 state 快照、interaction 快照和事件回放按同一规则更新权限/问题列表与等待态。
- 防止旧的异步空响应覆盖较新的 pending 请求。
- 保留现有恢复状态边界，并让回复失败时请求仍可见、错误可排查。

**Non-Goals:**

- 不把 `recovery_required` 交互重新变成可审批请求。
- 不改变 Permission Broker 的阻塞模型、权限策略语义或 Session 服务端生命周期。
- 不新增 HTTP 路由，不把敏感的 action/resource/reason 原文写入诊断日志。

## Decisions

### 1. 使用现有 interactions API 作为刷新补充快照

在 surface adapter 增加可选的 `loadInteractions` 能力，默认实现调用已存在的 interactions API。初始化和交互刷新同时读取 state 与 interactions；state 中已经存在的 pending 请求优先保留，interactions 中同 request ID 的 pending 数据用于补齐刷新时短暂缺失的请求。非 pending 记录只用于 recovery 状态判断，不加入可审批列表。

备选方案是把持久化 interaction 直接合并到 Server `/state` 的 `pendingPermissions`/`pendingQuestions`。该方案会把“可展示”与“当前有内存 waiter、可回复”混为一谈，可能在服务重启后把 recovery_required 误显示为可操作请求，因此不采用。

### 2. 用请求代际保护异步刷新

ChatSurface 在每次 interaction refresh 前递增 generation；响应提交前同时校验 Session lifecycle 和 generation。新的事件、初始化快照或显式回复会推进代际，使早发晚回的空列表或错误结果不能清空新请求。刷新失败只设置可重试 notice，不改变已有请求列表。

备选方案是使用 AbortController 取消每次旧请求。由于宿主注入的 adapter 不保证支持取消，代际校验作为统一且兼容的最后边界；若底层请求可取消，仍可继续由其自行优化。

### 3. 由权威交互列表驱动等待态

快照应用集中通过一个交互投影路径更新 permissions/questions，并按“pending Question → pending Permission → Session 原始状态”的顺序决定展示状态。列表为空时清除 stale `awaiting permission/question`，但不覆盖新的 terminal、recovering 或用户正在执行的状态。事件只负责即时 upsert 和触发刷新，不再拥有永久覆盖快照的优先权。

备选方案是只在列表区域做修补而保留事件直接设置 status；这无法解决“卡片消失但一直等待”的核心矛盾，因此不采用。

### 4. 日志沿用 Server 统一请求日志边界

不在浏览器直接输出 request body 或敏感资源字段。interactions 请求失败继续经过 Server 统一的 request failure logger，由现有 traceId/requestId 上下文关联；客户端保留可操作 notice。测试验证失败路径不会泄露 interaction payload。若后续需要更细粒度诊断，可在统一 logger 中按事件增加受控摘要，不在 ChatSurface 内引入独立日志实现。

## Risks / Trade-offs

- [Risk] 老宿主提供的自定义 adapter 没有 `loadInteractions` → [Mitigation] 能力保持可选，回退到已有 state.pendingPermissions/pendingQuestions，兼容旧宿主。
- [Risk] interaction store 与内存 waiter 在极短窗口内不同步 → [Mitigation] 保留 state 列表优先级、使用 request ID 去重，并在回复失败时不移除可见请求。
- [Risk] 同时存在 Permission 和 Question 时单一 surface status 只能表达一种等待态 → [Mitigation] 两类列表都保留并渲染，状态按固定优先级显示；不影响任一列表的操作性。
- [Risk] 历史事件回放仍可能产生旧的时间线卡片 → [Mitigation] 只允许 pending 快照驱动交互操作区；本次不改变已完成历史记录的时间线投影语义。

## Migration Plan

1. 在 ChatProtocolAdapter 中以可选能力接入现有 interactions API，并在默认 adapter 中启用。
2. 在 ChatSurface 中统一合并 pending 快照、加入 generation guard、修正等待态与失败保留行为。
3. 先运行 surface-adapter/chat-surface/server 的 focused tests，再运行受影响 package typecheck，最后运行根目录 `bun run check`。
4. 若出现兼容问题，可回滚本次前端 adapter 与 ChatSurface 变更；服务端既有 interactions API 无需迁移或数据修复。
