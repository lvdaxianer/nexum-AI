# Design

## Context

现有 Server 已经返回有界历史页，并用 `hasMore`、`nextBefore` 和 `snapshotID` 表达向前分页状态；ChatSurface 也已经在滚动到顶部时调用 `loadEarlierHistory`，并通过高度差修正滚动位置。详见 `proposal.md` 和对应 Spec Delta。

## Goals / Non-Goals

**Goals:**

- 让主 Session 首次加载及后续历史页默认使用 30 条消息。
- 让宿主继续通过 `historyPageSize` 指定 1～100 的页大小。
- 在主消息流顶部增加可聚焦、可点击的“加载更多”入口。
- 让点击和滚动触发共用同一个请求函数、忙碌锁、错误状态、游标更新和滚动锚定逻辑。

**Non-Goals:**

- 不新增或修改 Server、Protocol、Client 的 HTTP/API 契约。
- 不改变子代理 transcript 的独立 5 条分页策略。
- 不把历史改成无限列表，也不自动一次性加载完整 Session 历史。

## Decisions

### 1. 复用现有历史加载函数

将“加载更多”按钮直接接入现有 `loadEarlierHistory`，传入当前 conversation body。这样点击和滚动不会形成两套分页状态，也能复用 `historyLoading` 防重复、`historyError` 重试语义、`snapshotID` 快照保护和高度差滚动修正。相比新增一个独立分页控制器，这种方案的状态面更小，风险更低。

### 2. 默认值只在 ChatSurface 层调整

把 `DEFAULT_HISTORY_PAGE_SIZE` 调整为 30，并继续由 `resolveHistoryPageSize` 校验宿主输入。Server 默认值保持不变，因为 ChatSurface 的所有主历史请求都会显式传入页大小；直接修改 Server 默认会扩大非 ChatSurface 客户端的行为变化范围。

### 3. 按 `historyHasMore` 控制按钮显示

按钮放在 `.nexum-chat-stream` 顶部，只有服务端明确返回 `hasMore` 时渲染。请求期间按钮禁用并显示统一的加载状态；失败时保留错误提示和按钮，使用户可以原地重试。没有更早消息时不占用布局空间。

### 4. 保持自动触顶加载兼容

现有滚动到顶部自动加载继续保留，按钮是额外的显式入口而不是替代行为。两者都经过同一个 `historyLoading` 守卫，因此同一时刻最多一个请求；加载完成后仍按高度差恢复用户原来的可见位置。

## Risks / Trade-offs

- [Risk] 顶部按钮本身会改变消息流高度 → 高度差修正包含按钮保持的布局，测试覆盖请求后 scrollTop 的锚定逻辑和源码契约。
- [Risk] 用户在按钮和顶部滚动竞态下重复请求 → 复用 `historyLoading` 守卫，并让按钮在请求期间禁用。
- [Risk] 旧宿主依赖默认 20 条 → 这是用户明确要求的默认行为变更；宿主若需要其他值可继续传入 `historyPageSize`。

## Migration Plan

无需迁移数据库或升级 HTTP 协议。发布 ChatSurface 后，未传 `historyPageSize` 的宿主自动使用 30；需要固定旧页大小的宿主传入 `historyPageSize={20}` 或其它合法值即可。回滚只需恢复 ChatSurface 默认常量、按钮渲染和文档/测试变更。
