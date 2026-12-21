# 通知中心（Notification Center）实施计划

> **For agentic workers:** 本文件是 C01-C30 的唯一契约来源。子任务 C02-C30 必须逐条遵守第 2 节的契约语义，禁止改写、精简或重新解释；如发现契约与真实代码冲突，先在第 5 节「契约偏差与决策」记录并上报主 Agent，不得自行改契约。

**Goal:** 为 Nexum 交付一条端到端的通知能力：Core 领域模型与 Store 契约、Protocol 类型与错误码、四种持久化实现与 schema 迁移、Application 通知服务与运行时事件桥、Server HTTP/SSE 接口与能力声明、Client SDK 命名空间、Workbench 通知中心面板（列表/筛选/已读未读/删除/实时更新/空失败态/可访问性）、自动化测试与 7 语言能力文档。

**Architecture:** 通知是产品内的一个能力（capability），横跨 Core → Protocol → Persistence → Application → Server → Client → Workbench 现有分层，不新增运行时表面。通知按 `recipientID` 作用域隔离（默认 `"local"`），持久化独立于 Session 与 Goal；运行时事件通过包装现有 `NexumEventHub` 转成通知，实时推送使用独立的全局 SSE 端点（现有事件 Hub 按 `sessionID` 订阅，不能承载全局通知）。

**Tech Stack:** TypeScript、Bun test、SolidJS + `@kobalte/core/dialog`、Bun `Database`（SQLite）、PostgreSQL、oxlint、`tsc6`（`bun run typecheck`）。

**任务编排:** 30 个子任务 C01-C30，彼此边界清晰，主 Agent 负责按依赖并行调度与汇总。

---

## 1. 现状勘察结论

### 1.1 现有分层与责任人

| 层次 | 包 | 现状职责 | 通知改造入口 |
| --- | --- | --- | --- |
| Core | `packages/nexum-core` | 领域类型与端口契约（Store 接口），当前由单个 `src/index.ts` 聚合（3733 行）并以 `export { X } from "./goal.js"` 形式导出子模块（`nexum-core/src/index.ts:3596`） | 新增 `src/notification.ts` 并在 `src/index.ts` 导出 |
| Protocol | `packages/nexum-protocol` | 协议类型、常量、`NEXUM_ERROR_CODES`（`index.ts:35`）、`NEXUM_EVENT_TYPES`（`index.ts:92`）、`NEXUM_API_PREFIX = "/api/nexum"`（`index.ts:3`） | 追加通知类型、常量与 3 个错误码 |
| Persistence（端口组合） | `packages/nexum-persistence` | `NexumPersistence` 组合字段（`composition.ts:61`）、`NexumEventHub` 端口（`events.ts:14`）、各 Store 的 memory/file 实现 | 新增 `src/notification-store.ts`（memory/file 实现）与 `notificationStore?` 字段 |
| Persistence（memory/file 适配器） | `packages/nexum-persistence-memory`、`packages/nexum-persistence-file` | 只做 re-export（`memory/src/index.ts`、`file/src/index.ts`），实际实现在 `nexum-persistence/src/*` | 各补一行导出 |
| Persistence（SQLite） | `packages/nexum-persistence-sqlite` | `openNexumSqliteDatabase` + schema 版本号（`database.ts:14` `SQLITE_SCHEMA_VERSION = 1`、`database.ts:62` `PRAGMA user_version = 1`）；Store 以 `nexum_record(namespace, record_key, payload)` 为主（`records.ts:6-38`），`nexum_event` 是唯一的专用表 | schema v2 + 专用通知表 + `notification-store.ts` + 组合字段 |
| Persistence（PostgreSQL） | `packages/nexum-persistence-postgres` | `POSTGRES_SCHEMA_VERSION = 3`（`migrations.ts:119`）、`POSTGRES_MIGRATIONS` 版本数组带 sha256 checksum（`migrations.ts:122-134`）、advisory lock + checksum 校验（`migrations.ts:150-189`） | version 4 migration + 通知表 + `notification-store.ts` + 组合字段 |
| Application | `packages/nexum-application` | `NexumRuntimeOptions`（`index.ts:256`）、`NexumDefaultRuntime`（`index.ts:356`）、`createEmbeddedRuntime`（`index.ts:401`）、`eventHub = options.eventHub ?? persistence.eventHub`（`index.ts:446`）、`pluginEvents` 事件包装（`index.ts:503-514`） | 新增 `src/notification-runtime.ts` 并在 `createEmbeddedRuntime` 装配 |
| Server | `packages/nexum-server` | `NEXUM_FEATURES`（`index.ts:163`）、`NEXUM_CAPABILITIES`（`index.ts:188`）、`capabilitiesFor`（`index.ts:2220`）、`startNexumServer`（`index.ts:539`）、`handleRequest`（`index.ts:805`）、`streamEvents`（`index.ts:4336`） | 新增 `src/notification-api.ts` 路由，`handleRequest` 早退式委派 |
| Client | `packages/nexum-client` | `Nexum.make({ baseUrl, fetch })`（`index.ts:248-252`）、内部 `request<T>` 拼接 `NEXUM_API_PREFIX`（`index.ts:252`）、`requestJson` 校验 `data` envelope（`index.ts:794`） | 增加 `notifications` 命名空间 |
| Workbench | `packages/nexum-test` | `main.tsx` 内 `apiBaseUrl`（`main.tsx:90`）与 `client = Nexum.make({ baseUrl: apiBaseUrl })`（`main.tsx:91`）、侧栏 `<aside class="app-sidebar">` + `<nav class="side-nav">`（`main.tsx:1516-1519`）、`Drawer`（`drawer.tsx:26`） | 新增通知状态、面板、实时模块、样式与侧栏入口 |

依赖方向约束（`AGENTS.md`）：Schema → Core/Protocol → Server；Client 运行时代码只能依赖 Schema 与 Protocol，不能依赖 Core 或 Server。通知实现必须遵守该方向：应用层引用 Core 类型，Server 通过 Application 暴露的服务访问 Store，Client 只引用 Protocol 类型。

### 1.2 请求鉴权与响应契约

- 鉴权：`startNexumServer` 取 `authToken = options.authToken?.trim() || undefined`（`server/src/index.ts:542`），非回环监听无 token 直接抛错（`assertHostSecurity`，`index.ts:6411`）。请求分派处 `isPublicPath(path) || isAuthorizedRequest(request, authToken)`（`index.ts:655`），否则 401 `NEXUM_AUTH_REQUIRED`（`index.ts:700`）。
- `isPublicPath`（`index.ts:6439`）只放行 `/health/live` 与 `/health/ready`；`isAuthorizedRequest`（`index.ts:6450`）要求 `Bearer ` 前缀并用 `timingSafeEqual` 比较。因此新增的 `/api/nexum/notifications*` 路径天然受现有 Bearer token 保护，**不需要**新增鉴权分支。
- 成功响应：`jsonResponse(body, traceId, includeMeta = true)`（`index.ts:6333`）输出 `{ ...body, meta: { protocolVersion: "nexum.runtime.v1", traceId } }`，并带 `cache-control: no-store` 与 `x-trace-id` 响应头。业务数据统一包在 `data` 字段下（如 `jsonResponse({ data: response }, traceId)`）。
- 错误响应：`errorResponse(status, errorCode, message, traceId, data?)`（`index.ts:6366`）输出 `{ errorCode, message, traceId, data?, meta: { protocolVersion, traceId } }`。既有错误码多以字面量使用，例如 `NEXUM_INVALID_REQUEST`、`NEXUM_METHOD_NOT_ALLOWED`、`NEXUM_ROUTE_NOT_FOUND`（`index.ts:1505`），**这些字面量并不在 `NEXUM_ERROR_CODES` 中**；`NEXUM_ERROR_CODES`（`protocol/src/index.ts:35`）收录的是领域级错误码。
- 路由未命中兜底：`handleRequest` 末尾返回 404 `NEXUM_ROUTE_NOT_FOUND`（`index.ts:1505`）。新路由必须在兜底之前完成匹配。
- 请求体读取：`readJsonRequest(request, maxBytes = 1_048_576)`（`index.ts:764`）在 JSON 解析前限制体积，解析失败返回 `undefined`。通知接口沿用该 1MB 上限语义。
- `traceId` 在 `handleRequest` 入口解析：`const traceId = requestTraceId ?? traceIdFrom(request.headers.get(TRACE_ID_HEADER))`、`const url = new URL(request.url)`（`index.ts:849-850`）。契约规定的统一通知路由函数正是在这两行之后被调用。

### 1.3 现有持久化模式

- `NexumPersistence`（`persistence/src/composition.ts:61`）用「必需字段 + 可选字段」混合组合：可选 Store 字段为 `executionJournal?`（`composition.ts:63`）、`promptQueueStore?`（`:64`）、`goalStore?`（`:65`）、`capabilityManifestStore?`（`:66`）、`workspaceLifecycle?`（`:84`）、`orchestrationStore?`（`:85`），另有回调字段 `atomicDelete?`（`:86`）；`createFilePersistence`（`:127`）与 `createMemoryPersistence`（`:180`）提供全部可选 Store 字段，两者都不提供 `atomicDelete`（仅 SQLite/Postgres 提供）。
- memory/file 实现集中在 `packages/nexum-persistence/src/*-store.ts`，采用 `createInMemoryXStore` / `createFileXStore(options)` 两个工厂 + 一个内部 `createXStore({ read, write })` 共享逻辑（参考 `goal-store.ts:8-95`：串行 `exclusive` 队列、`randomUUID()` 生成 ID、文件写入用临时文件 + `rename` 原子替换、文件格式带 `version: 1` 校验）。适配器包（memory/file）只做 re-export。
- SQLite：schema 版本管理只有 `PRAGMA user_version`（`database.ts:23`），当前只有 `schemaVersion === 0 → migrateToVersionOne`（`database.ts:33`）一条路径，版本高于支持值时报 `schema_unsupported`（`database.ts:24-31`）。通用 Store 走 `nexum_record` 的 namespace 分区；`readRecords` 有 10 000 行上限（`records.ts:4`）。`nexum_event` 证明了「需要排序/索引/唯一约束的数据用专用表」的既有先例。注意：SQLite 组合当前**没有**提供 `goalStore`、`capabilityManifestStore`、`promptQueueStore`（`sqlite/src/composition.ts:46-76`；PostgreSQL 组合同样缺，`postgres/src/composition.ts:45-67`），说明可选字段允许部分适配器缺省；但通知契约要求四种适配器全部提供 `notificationStore`。
- PostgreSQL：migration 是静态数组，每项 `{ version, checksum, sql }`，checksum 为 SQL 字符串的 sha256（`migrations.ts:85`、`103`、`116`）；`migratePostgresDatabase` 在一个事务里取 `pg_advisory_xact_lock`、建 `nexum_schema_migrations`、校验已应用版本的 checksum（`validateMigrationRows`）、按版本号顺序补齐缺失 migration（`applyPendingMigrations`）。`POSTGRES_SCHEMA_VERSION` 是最新版本号的单一来源，最后一项 migration 直接复用它（`migrations.ts:131`）。
- 幂等/唯一约束先例：`nexum_subagent` 使用部分唯一索引 `(parent_session_id, idempotency_key) WHERE idempotency_key IS NOT NULL`（`migrations.ts:114`）；SQLite 侧通知的 `(recipient_id, dedupe_key)` 唯一索引需要同样处理 `NULL` 语义。

### 1.4 现有 SSE 机制与结论

- `NexumEventHub`（`persistence/src/events.ts:14`）暴露 `subscribe(sessionID, options)`（`:15`）、`replay`（`:16`）、`lastSequence`（`:17`）、可选 `oldestSequence?`（`:18`）、`nextSequence`（`:19`）、`append`（`:20`）、`delete`（`:21`）、可选 `ready?`（`:23`），以及从 `EventSink` 继承的必填 `publish`（`core/src/index.ts:3349`）；订阅键是 `sessionID`（内部 `subscribers: Map<string, Set<Subscriber>>`，`events.ts:62`），历史窗口 256 条（`:47`）、去重窗口 512 条（`:50`）。SQLite 与 PostgreSQL 各有自己的 hub 实现（`sqlite/src/events.ts`、`postgres/src/events.ts`）。
- Server 的 `streamEvents`（`server/src/index.ts:4336`）以 sessionID 为参数：先校验 Session 存在（404）、校验游标过期（410）、`eventHub.subscribe(...)` 后构造 `ReadableStream`，首包为注释 `: nexum-events-connected` + `transport.connected` 事件，心跳默认 `heartbeatMs = 15_000`（来自 `options.sseHeartbeatMs`，`index.ts:518`），事件经 `formatSseEvent` 编码。
- **结论：** 现有 Hub 与 SSE 端点都以 `sessionID` 为订阅键，无法承载「按 recipientID 作用域、跨 Session 的全局通知流」。因此通知实时推送采用**进程内订阅（Application 通知服务自带的 listener 集合）+ 独立的全局 SSE 端点** `GET /api/nexum/notifications/events`，不复用 `eventHub.subscribe`。通知 SSE 的首包注释、`notification.ready` 事件、心跳注释均为通知专用（见 2.6）。

### 1.5 前端工作台结构（`packages/nexum-test`）

- 入口 `src/main.tsx`：组件 props 含 `apiBaseUrl?: string`（`main.tsx:86`），`const apiBaseUrl = props.apiBaseUrl ?? defaultApiBaseUrl()`（`main.tsx:90`）、`const client = Nexum.make({ baseUrl: apiBaseUrl })`（`main.tsx:91`）。
- 侧栏结构：`<aside class="app-sidebar">` → `<div class="nav-rail">` → `<nav class="side-nav" aria-label="主导航">`（`main.tsx:1516-1519`）。导航项以 `RailTooltip` 包裹，触发器为 `<a class="nav-item rail-item">` 或 `Drawer` 的 `triggerClass="nav-item rail-item"`（如 Skills 项：`RailTooltip` `main.tsx:1528`、`Drawer` `:1529`、`triggerClass="nav-item rail-item"` `:1537`）。已有 `.rail-label`、`.rail-dot` 类。
- `Drawer`（`src/drawer.tsx:26`）：基于 `@kobalte/core/dialog` 的右侧抽屉，props `title`、`description?`、`open`、`onOpenChange`、`triggerClass?`、`triggerTitle?`、`contentClass?`、`scoped?`、`trigger`、`children`。遮罩、焦点约束与 ESC 关闭由 Kobalte 处理；面板内含 `.drawer-header`（`.drawer-title`）与 `.drawer-body`。
- 样式 `src/styles.css`：主题变量在 `:root`（`styles.css:3`）与 `:root[data-theme="dark"]`（`styles.css:3241`）两处定义；已有 `@media (prefers-reduced-motion: reduce)`（`styles.css:2996`、`3228`）与 `.nav-item.rail-item` 规则（`styles.css:193-217`）。当前**没有** `.rail-badge` 类，也没有任何 `.notification-*` 类。
- 工作台当前没有 `EventSource` 用法（`grep EventSource packages/nexum-test/src` 无结果），SSE 消费是新引入的面；轮询先例为 `mcpPollingTimer = setInterval(...)`（`main.tsx:297`）。
- 既有静态契约测试先例：`packages/nexum-chat-surface/test/chat-styles.test.ts` 用 `Bun.file(...).text()` 读取 `src/*.tsx` 与 `src/styles.css`，对类名、属性、CSS 规则做断言。前端通知测试沿用该形态（源码/纯函数断言），不引入浏览器。

### 1.6 测试约定

- 根 `package.json` 的 `test` 脚本是守卫：`echo 'do not run tests from root' && exit 1`（`package.json:24`），根 `bunfig.toml` 设 `[test] root = "./do-not-run-tests-from-root"`。测试必须在包目录内运行（如 `cd packages/nexum-core && bun test`）。
- 各包脚本：`test` = `bun test`，`typecheck` = `tsc6 --noEmit`（部分包另有 `typecheck:tsc`）。根脚本：`lint` = `oxlint packages/nexum-*`、`typecheck` = `bun turbo typecheck --concurrency=3`、`check` = `lint && typecheck`、`verify:docs` = `bun run script/verify-nexum-docs.ts`。
- 测试写法先例：`packages/nexum-server/test/goal-api.test.ts` 用 `startNexumServer({ port: 0, runtime, ... })` + 原生 `fetch` 断言 HTTP 状态与 `{ data }` 信封，`afterEach` 关闭 server 与清理临时目录；`packages/nexum-persistence/test/goal-store.test.ts` 直接测 Store（内存 + 文件重开）。`bun:test` 的 `describe/test/expect` 为唯一测试框架，避免 mock。
- `packages/nexum-test` 的 `test/permission.smoke.spec.ts` 是 Playwright 端到端用例（`@playwright/test`，靠 `test:smoke` 脚本先 `vite build` 再指定文件运行），**不纳入 `bun test` 回归范围**；该包回归只跑 `bun test test/*.test.ts`（纯函数与静态源码断言）。
- 既有 server 协议断言：`packages/nexum-server/test/protocol-v1.test.ts:20-47` 通过 HTTP 校验 `/api/nexum/capabilities` 的 `features`、`capabilities`、`eventTypes === NEXUM_EVENT_TYPES`。新增通知能力必须在这里补断言（C14）。
- 既有错误码精确断言：`packages/nexum-protocol/test/model-contract.test.ts:113-142` 用 `expect(NEXUM_ERROR_CODES).toEqual([...])` 固定了全部 29 个错误码的顺序与内容。C03 加入 3 个通知错误码后该用例必然失败，而 `model-contract.test.ts` 不在 C03 的允许修改文件列表内（处置见第 5 节）。

### 1.7 多语言文档约定

- 能力文档位于 `docs/capabilities/<name>[.<locale>].md`，无后缀为英文。现有 locale 后缀集合：`zh-CN`、`zh-TW`、`ja-JP`、`ko-KR`、`es`、`pt-BR`（例如 `docs/capabilities/context-and-history.es.md`、`events.pt-BR.md`）。
- 文档中心是 `docs/README.md` 与 `docs/README.<locale>.md` 共 7 份（`README.md`、`README.zh-CN.md`、`README.zh-TW.md`、`README.ja-JP.md`、`README.ko-KR.md`、`README.es.md`、`README.pt-BR.md`），但其中只有 `docs/README.md`（"Find a capability" 表格 `:42-56`）与 `docs/README.zh-CN.md`（"按能力使用" 表格 `:31-46`，行链接 `:33-46`）含能力表，行链接指向 `capabilities/<name>[.<locale>].md`；另外 5 份（`README.zh-TW.md`、`README.ja-JP.md`、`README.ko-KR.md`、`README.es.md`、`README.pt-BR.md`）各 32 行，是没有能力表的简版存根，仅 `:29` 有一条 `capabilities/session.md` 链接。
- `script/verify-nexum-docs.ts` 只校验每个 `packages/nexum-*` 的 `README.md` 与 `docs/modules/<package>.md`（含 `npm install nexum-ai` 与子路径说明），**不校验** `docs/capabilities/*` 与语言齐套性；因此 C28/C29 必须自查 7 份文档与 7 份 README 链接一致，再运行 `bun run verify:docs` 保证没有回归。
- 协议层支持的语言集合较小（`NEXUM_SUPPORTED_LOCALES = ["zh-CN", "en-US", "ja-JP"]`，`protocol/src/index.ts:6`），与文档语言集合不同，二者不要混淆。

### 1.8 勘察发现的约束与偏差（C02-C30 必读）

1. **可选字段与四种适配器：** `NexumPersistence.notificationStore` 声明为可选（与 `goalStore?` 一致），但契约要求 memory/file/sqlite/postgres 四种组合都实际提供（2.4）。SQLite 组合（`sqlite/src/composition.ts:46-76`）与 PostgreSQL 组合（`postgres/src/composition.ts:45-67`）当前都缺 `goalStore`、`capabilityManifestStore`、`promptQueueStore`，C05/C06 不能以可选字段为理由省略 `notificationStore`。
2. **错误码风格：** 现有 400/401/405 用字面量字符串，不在 `NEXUM_ERROR_CODES`；C03 新增的三个错误码**必须**同时以常量和加入 `NEXUM_ERROR_CODES` 两种形式落地，通知接口的 400/401/405 沿用现有字面量风格（`NEXUM_INVALID_REQUEST`、`NEXUM_AUTH_REQUIRED`、`NEXUM_METHOD_NOT_ALLOWED`），保持与既有响应一致。
3. **`RuntimeEvent.eventID` 可选：** `nexum-core/src/index.ts:3331` 标注 `eventID?`。契约的 `dedupeKey = `${event.type}:${event.eventID}`` 在 `eventID` 缺失时会退化成 `"type:undefined"` 并让不同事件互相吞掉。**实现约定（C07 必须固化并测试）：** 包装后的 Hub 在 `append` 路径使用 hub 返回的 `committedEvent`（Hub 在 `append` 时用 `randomUUID()` 补齐 `eventID`，`persistence/src/events.ts:113`）；`publish` 路径若 `event.eventID` 缺失，`mapRuntimeEventToNotification` 返回 `undefined`（不产生通知）。该边界补全不改变契约其余语义。`nexum-application/src/index.ts:503-514` 的 `pluginEvents` 是现有 Hub 包装先例，C07 可沿用同一写法；C08 应替换 `index.ts:446` 的 `eventHub`，这样经 `pluginEvents` 及所有直接使用者发布的事件都会被统一观察。
4. **通知 SSE 与事件 SSE 的编码差异：** 既有 `streamEvents` 的心跳是 `transport.heartbeat` 事件而不是注释；通知 SSE 按契约使用注释心跳 `: nexum-notification-heartbeat`，两套编码不要互相改造。
5. **Client `requestJson` 强制 JSON：** `requestJson` 固定 `accept`/`content-type: application/json` 并在非 2xx 时抛 `NexumClientError`（`client/src/index.ts:794-803`）。通知 SDK 全部走 JSON 接口，SSE 由前端自行用 `EventSource` 连接 `${apiBaseUrl}/api/nexum/notifications/events`，不走 `requestJson`。
6. **前端 `response` 信封：** `NexumResponse<T>` 是 `{ data, meta }` 包裹，SDK 方法返回 `NexumResponse<T>`，前端读取 `response.data`。工作台没有把 `authToken` 传入 `Nexum.make` 的位置（`options` 仅 `baseUrl`、`fetch`），本地默认无 token；带 token 场景下 SSE 需要 `EventSource` 之外的传输，本计划范围内只要求 URL 正确与可注入（2.8）。
7. **`nexum-test` 的 `bun test` 会命中 `.spec.ts`：** 该包 `test` 脚本是裸 `bun test`，但回归范围明确排除 Playwright `.spec.ts`，命令必须写成 `bun test test/*.test.ts`。
8. **`handleRequest` 是长位置参数函数：** 已 42 个位置参数（签名 `server/src/index.ts:805-848`，参数占 `:806`-`:847`）。C09 继续按位置追加通知服务参数时，必须同步更新 `startNexumServer` 的唯一调用点（实参 `index.ts:657`-`:698`，调用表达式 `:656`-`:699`），并保持参数顺序与调用点一致；`grep handleRequest` 确认全仓库只有这 1 处调用。
9. **`capabilitiesFor` 特例：** `capabilitiesFor`（`index.ts:2220`）只对 `mcp` 与 `workspace_lifecycle` 做 status 改写；`notification` 恒为 `enabled`，不要加特例分支。
10. **`/api/nexum/capabilities` 响应是严格断言对象：** 新增 `notificationEventTypes` 字段后，`protocol-v1.test.ts` 既有的 `eventTypes` 断言不变，新增字段由 C14 断言。

---

## 2. 通知中心统一契约

> 本节为 C02-C30 的共同契约。任何子任务不得改写语义；只能在实现细节上补齐契约未覆盖的边界，并在 PR/汇报中标注。

### 2.1 范围与术语

- **recipientID**：通知接收者作用域，默认 `"local"`。HTTP 通过请求头 `x-nexum-recipient` 指定（SSE 额外允许查询参数 `recipientID`），合法格式 `^[A-Za-z0-9._:-]{1,64}$`，非法返回 400 `NEXUM_INVALID_REQUEST`。
- **分类 category**：`session | subagent | workspace | plugin | system`。
- **严重级别 severity**：`info | success | warning | error`。
- **状态 status**：`unread | read`。
- **默认分页** limit=20，最大 100。
- 通知的作用域隔离由 recipientID 承担：读取、写入、已读、删除都只在当前 recipientID 内可见；跨 recipient 访问仍存在但不可见时才报 403（见 2.6 错误契约）。

### 2.2 Core 领域模型（C02 实现于 `packages/nexum-core/src/notification.ts`）

**常量**

- `NEXUM_NOTIFICATION_CATEGORIES`
- `NEXUM_NOTIFICATION_SEVERITIES`
- `NEXUM_NOTIFICATION_STATUSES`
- `NEXUM_NOTIFICATION_DEFAULT_RECIPIENT = "local"`
- `NEXUM_NOTIFICATION_DEFAULT_LIMIT = 20`
- `NEXUM_NOTIFICATION_MAX_LIMIT = 100`
- `NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT = "1970-01-01T00:00:00.000Z"`

**类型**

- `NexumNotification`：`notificationID, recipientID, category, severity, title, body, sessionID?, sourceType?, sourceID?, dedupeKey?, createdAt, updatedAt, readAt?`（全部 `readonly`）。
- `NexumNotificationCreateInput`：`recipientID?, category, severity, title, body, sessionID?, sourceType?, sourceID?, dedupeKey?`。
- `NexumNotificationFilter`：`status?, category?, severity?, sessionID?`。
- `NexumNotificationStoreQuery`：`recipientID, filter?, cursor?, limit?`（cursor 为上一页最后一条的 notificationID）。
- `NexumNotificationStorePage`：`items, nextCursor?, total`（total = 满足 filter 的记录总数，不受 cursor/limit 影响）。
- `NexumNotificationPage`（服务层/协议页）：`items, nextCursor?, unreadCount, total`。
- `NexumNotificationPreference`：`recipientID, mutedCategories, mutedSeverities, realtimeEnabled, updatedAt`。
- `NexumNotificationPreferenceUpdate`：`mutedCategories?, mutedSeverities?, realtimeEnabled?`。
- `NexumNotificationCreateResult`：`{ notification?: NexumNotification; suppressed: boolean }`。
- `NexumNotificationEventType`：`"notification.created" | "notification.updated" | "notification.deleted" | "notification.read_all"`。
- `NexumNotificationEvent`：`{ type, recipientID, notificationID?, notification?, updated?, occurredAt }`。

**`NexumNotificationStore` 接口**（纯持久化，不做偏好过滤、不做鉴权）

- `list(query: NexumNotificationStoreQuery): Promise<NexumNotificationStorePage>`——按 `createdAt DESC, notificationID DESC` 排序；cursor 指向的记录不存在时统一约定抛出 `NexumNotificationStoreError("invalid_cursor")`，由服务层转 400。
- `get(notificationID): Promise<NexumNotification | undefined>`
- `create(input): Promise<NexumNotification>`——相同 `recipientID + dedupeKey` 已存在时幂等返回既有记录，不新建。
- `update(notification): Promise<NexumNotification>`
- `delete(notificationID): Promise<boolean>`
- `unreadCount(recipientID): Promise<number>`
- `markAllRead(recipientID, options: { readAt: string; filter?: NexumNotificationFilter }): Promise<number>`——只更新 unread 且匹配 filter/recipient 的记录，返回更新条数。
- `getPreference(recipientID): Promise<NexumNotificationPreference>`——不存在时返回默认偏好：空数组、`realtimeEnabled = true`、`updatedAt = NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT`。
- `updatePreference(recipientID, update): Promise<NexumNotificationPreference>`
- 可选 `deleteBySession?(sessionID): Promise<void>`

**`NexumNotificationStoreError`**：带 `code: "invalid_cursor" | "invalid_input"` 的错误类。

### 2.3 Protocol 契约（C03 实现于 `packages/nexum-protocol/src/index.ts`）

**错误码常量**（并加入 `NEXUM_ERROR_CODES`）

- `NEXUM_NOTIFICATION_NOT_FOUND`
- `NEXUM_NOTIFICATION_FORBIDDEN`
- `NEXUM_NOTIFICATION_PREFERENCE_INVALID`

**常量**

- `NEXUM_NOTIFICATION_CATEGORIES`
- `NEXUM_NOTIFICATION_SEVERITIES`
- `NEXUM_NOTIFICATION_STATUSES`
- `NEXUM_NOTIFICATION_DEFAULT_RECIPIENT`
- `NEXUM_NOTIFICATION_RECIPIENT_HEADER = "x-nexum-recipient"`
- `NEXUM_NOTIFICATION_DEFAULT_LIMIT = 20`
- `NEXUM_NOTIFICATION_MAX_LIMIT = 100`
- `NEXUM_NOTIFICATION_EVENT_TYPES`（4 个事件类型：`notification.created`、`notification.updated`、`notification.deleted`、`notification.read_all`）

**类型**

- `NexumNotification`
- `NexumNotificationCategory`
- `NexumNotificationSeverity`
- `NexumNotificationStatus`
- `NexumNotificationCreateInput`
- `NexumNotificationCreateResult`
- `NexumNotificationListQuery`（`status?, category?, severity?, sessionID?, cursor?, limit?`）
- `NexumNotificationPage`（`items, nextCursor?, unreadCount, total`）
- `NexumNotificationUnreadCount`（`unreadCount`）
- `NexumNotificationPreference`
- `NexumNotificationPreferenceUpdate`
- `NexumNotificationMarkAllInput`（`category?, severity?, sessionID?`）
- `NexumNotificationMarkAllResponse`（`updated, unreadCount`）
- `NexumNotificationDeleteResponse`（`notificationID, deleted`）
- `NexumNotificationEventData`

### 2.4 持久化与迁移（C04-C06）

- `NexumPersistence` 新增可选字段 `notificationStore?: NexumNotificationStore`；memory/file/sqlite/postgres 组合都提供该字段。
- **SQLite：** schema 版本从 1 升到 2；新建 `nexum_notification` 与 `nexum_notification_preference` 表 + 必要索引（recipient/status/created_at、recipient+dedupe_key 唯一）；`schemaVersion === 1` 时执行 v2 迁移，`schemaVersion === 0` 时直接创建全部到 v2；`user_version = 2`。
- **PostgreSQL：** `POSTGRES_SCHEMA_VERSION` 从 3 升到 4；新增 version 4 migration（`nexum_notification` 与 `nexum_notification_preference` 表、唯一部分索引 `(recipient_id, dedupe_key) WHERE dedupe_key IS NOT NULL`、查询索引），migration 数组保持版本递增与 checksum 校验。

### 2.5 Application 服务契约（C07-C08）

新文件 `packages/nexum-application/src/notification-runtime.ts`，导出 `createNexumNotificationService` 与 `createNotificationAwareEventHub`、`mapRuntimeEventToNotification`。

**服务方法**

- `list(input)`：内部调用 store，组装 `unreadCount` 与 `total`；默认 limit；cursor 校验转稳定错误。
- `unreadCount({ recipientID })`
- `get(notificationID)`
- `create(input)`
- `markRead(notificationID)`：幂等，已读时不变且不发事件。
- `markUnread(notificationID)`：幂等。
- `markAllRead({ recipientID, filter })`：返回 `{ updated, unreadCount }`，`updated > 0` 时发 `notification.read_all`。
- `delete(notificationID)`：返回 boolean。
- `getPreference(recipientID)`
- `updatePreference(recipientID, update)`
- `subscribe(listener)`：返回取消函数。
- `observeRuntimeEvent(event): Promise<void>`：捕获全部错误，绝不抛出。

**偏好语义**

- `create(input)` 先取偏好；若 `category ∈ mutedCategories` 或 `severity ∈ mutedSeverities`，返回 `{ suppressed: true }` 且不落库、不发事件；否则调用 `store.create` 并在**新建**时发布 `notification.created`（dedupe 命中既有记录时不重复发事件）。
- `realtimeEnabled = false` 只影响前端是否建立 SSE 订阅（前端轮询回退），服务端不阻断 SSE。

**运行时事件映射 `mapRuntimeEventToNotification(event)`**（返回 `NexumNotificationCreateInput | undefined`，recipientID 默认 `"local"`，`dedupeKey = `${event.type}:${event.eventID}``）

| 事件类型 | category | severity | title |
| --- | --- | --- | --- |
| `session.completed` | session | success | Session 运行完成 |
| `session.failed` | session | error | Session 运行失败 |
| `session.cancelled` | session | info | Session 已取消 |
| `run.failed` | session | error | 运行失败 |
| `run.timeout` | session | error | 运行超时 |
| `subagent.result.ready` | subagent | success | 子代理结果已就绪 |
| `subagent.failed` | subagent | error | 子代理失败 |
| `subagent.cancelled` | subagent | info | 子代理已取消 |
| `workspace.integration.conflicted` | workspace | warning | 工作区集成冲突 |
| `workspace.failed` | workspace | error | 工作区失败 |
| `workspace.cleaned` | workspace | success | 工作区已清理 |
| `plugin.failed` | plugin | warning | 插件运行失败 |
| `coding-loop.limit.reached` | session | warning | 达到循环上限 |
| `permission.requested` | session | warning | 等待权限确认 |

- `body` 必须包含 sessionID（如 `Session ${sessionID} ...`）；`sessionID` 字段写入通知；`sourceType = "runtime-event"`、`sourceID = event.eventID`。
- 其他事件返回 `undefined`。
- 补充边界（见 1.8 第 3 条）：`event.eventID` 缺失时返回 `undefined`，避免 dedupeKey 退化。
- 上表 14 个事件类型全部已存在于 `NEXUM_EVENT_TYPES`（`protocol/src/index.ts:114-182`），无需新增事件类型。

**`createNotificationAwareEventHub(eventHub, service)`**

完整实现 `NexumEventHub`（委托 `subscribe`/`replay`/`lastSequence`/`oldestSequence`/`nextSequence`/`append`/`publish`/`delete`/`ready`），在 `append`/`publish` 成功后调用 `service.observeRuntimeEvent(committedEvent)`；通知失败不得影响事件发布（吞掉异常）。

**`createEmbeddedRuntime` 装配（C08）**

- `notificationStore = options.notificationStore ?? persistence.notificationStore ?? createInMemoryNotificationStore()`
- `notificationService = options.notificationService ?? createNexumNotificationService({ store: notificationStore })`
- `eventHub` 使用包装后的 aware hub
- `NexumDefaultRuntime` 暴露 `notificationService` 与 `notificationStore`
- `NexumRuntimeOptions` 增加可选 `notificationStore`、`notificationService`
- 从 `nexum-application` 导出 `createNexumNotificationService` 与相关类型

### 2.6 HTTP API 契约（C09-C14，全部位于 `/api/nexum/notifications` 前缀，受现有 Bearer `authToken` 保护）

| 方法与路径 | 请求 | 成功响应 |
| --- | --- | --- |
| `GET /api/nexum/notifications` | query `status`（unread\|read）、`category`、`severity`、`sessionID`、`cursor`、`limit`（1..100 整数） | 200 `{ data: { items, nextCursor?, unreadCount, total } }` |
| `GET /api/nexum/notifications/unread-count` | — | 200 `{ data: { unreadCount } }` |
| `GET /api/nexum/notifications/preferences` | — | 200 `{ data: preference }` |
| `PUT /api/nexum/notifications/preferences` | body `{ mutedCategories?, mutedSeverities?, realtimeEnabled? }` | 200 `{ data: preference }`（去重并排序数组） |
| `POST /api/nexum/notifications` | body `{ category, severity, title, body, sessionID?, sourceType?, sourceID?, dedupeKey? }` | 200 `{ data: { notification: NexumNotification \| null, suppressed: boolean } }` |
| `POST /api/nexum/notifications/:notificationID/read` | — | 200 `{ data: notification }`（幂等） |
| `POST /api/nexum/notifications/:notificationID/unread` | — | 200 `{ data: notification }`（幂等） |
| `POST /api/nexum/notifications/read-all` | body 可选 `{ category?, severity?, sessionID? }` | 200 `{ data: { updated, unreadCount } }` |
| `DELETE /api/nexum/notifications/:notificationID` | — | 200 `{ data: { notificationID, deleted: true } }`；不存在 → 404 |
| `GET /api/nexum/notifications/events`（SSE） | 可选 query `recipientID` | `text/event-stream` |

**错误契约**

- 未授权 → 401 `NEXUM_AUTH_REQUIRED`（现有中间件）。
- 通知存在但 recipientID 不匹配 → 403 `NEXUM_NOTIFICATION_FORBIDDEN`。
- 不存在 → 404 `NEXUM_NOTIFICATION_NOT_FOUND`。
- 方法不支持 → 405 `NEXUM_METHOD_NOT_ALLOWED`。
- 非法 JSON/字段 → 400 `NEXUM_INVALID_REQUEST`（`limit` 非 1..100 整数、非法枚举、缺失/空 `title`/`body`、非法 recipientID 均归此类）。
- 偏好非法（未知字段/类型错误/非法枚举） → 400 `NEXUM_NOTIFICATION_PREFERENCE_INVALID`。
- 所有错误体沿用现有 `errorResponse` 形状（`{ errorCode, message, traceId, data?, meta }`）。

**SSE 契约（`GET /api/nexum/notifications/events`）**

- 响应头：`content-type: text/event-stream; charset=utf-8`、`cache-control: no-store`。
- 连接立即发送注释 `: nexum-notification-events-connected` 与 `event: notification.ready`，data `{ recipientID, unreadCount, occurredAt }`。
- 之后只推送当前 recipientID 的事件：
  - `notification.created` / `notification.updated`：data `{ notification, unreadCount, occurredAt }`
  - `notification.deleted`：data `{ notificationID, unreadCount, occurredAt }`
  - `notification.read_all`：data `{ updated, unreadCount, occurredAt }`
- 心跳注释 `: nexum-notification-heartbeat`，间隔 `sseHeartbeatMs ?? 15000`。
- 断开时取消订阅。

**能力声明（C14）**

- `NEXUM_FEATURES` 增加 `"notification"`。
- `NEXUM_CAPABILITIES` 增加 `{ id: "notification", version: "1", status: "enabled", operations: ["list", "unread_count", "create", "mark_read", "mark_unread", "mark_all_read", "delete", "preferences", "subscribe"] }`。
- `/api/nexum/capabilities` 响应增加 `notificationEventTypes` 字段。

**实现位置**

新文件 `packages/nexum-server/src/notification-api.ts` 导出一个统一路由函数（由 `handleRequest` 在解析 `traceId`/`url` 后调用；不匹配通知路径时返回 `undefined`），内部自带与 `index.ts` 完全一致的 `jsonResponse`/`errorResponse` 响应形状。

### 2.7 Client SDK 契约（C15）

`nexum-client` 增加 `notifications` 命名空间：`list(query?)`、`unreadCount()`、`preferences()`、`updatePreferences(input)`、`create(input)`、`markRead(notificationID)`、`markUnread(notificationID)`、`markAllRead(input?)`、`remove(notificationID)`；返回值均为 `NexumResponse<T>`（envelope，含 `data`）；路径与 HTTP 契约一致。

### 2.8 前端契约（C16-C23，位于 `packages/nexum-test`）

- `src/notifications-state.ts`：纯函数与类型（状态筛选、分类/严重级别标签、query 构造、列表合并/删除、未读计数、reducer），可被 `bun test` 直接测试。
- `src/notification-center.tsx`：导出 `NotificationCenter(props: { client: ReturnType<typeof Nexum.make>; apiBaseUrl: string })`，内部使用现有 `Drawer`（`title="通知中心"`、`triggerClass="nav-item rail-item"`、`trigger` 含 `aria-label="通知中心"` 与未读徽标），包含：列表、筛选（状态/分类/级别）、单条已读/未读切换、全部已读、删除、加载态（`role="status"` + `aria-live="polite"`）、空态（可区分「没有通知」与「筛选后无结果」）、失败态（`role="alert"` + 重试按钮）、`aria-live` 公告、键盘可达（真实 `button`、`focus-visible`、ESC 由 `Drawer` 处理）、`prefers-reduced-motion` 兼容样式。
- `src/notifications-realtime.ts`：可注入 `EventSource`/定时器的 SSE + 轮询回退模块；偏好 `realtimeEnabled=false` 或 SSE 不可用时轮询（默认 15000ms）；SSE URL `${apiBaseUrl}/api/nexum/notifications/events`。
- `src/styles.css`：补齐 `.rail-badge`、`.notification-*` 类样式（含明暗主题变量、窄屏响应式、`focus-visible`）。
- `src/main.tsx`：在侧栏导航中渲染 `<NotificationCenter client={client} apiBaseUrl={apiBaseUrl} />`。

### 2.9 测试与验收（C24-C30）

- 每个实现类子任务都在自己包内运行 `bun test` 与 `bun run typecheck`（或 `bun run typecheck:tsc`），并报告命令与结果。
- 集成测试：server header 鉴权/HTTP 契约/SSE（`packages/nexum-server/test/notifications-api.test.ts`、`notification-errors.test.ts`）、application 服务与事件桥（`packages/nexum-application/test/notification-runtime.test.ts`）、client SDK 契约（`packages/nexum-client/test/notifications.test.ts`）、前端状态/实时/静态契约测试（`packages/nexum-test/test/*.test.ts`）。
- 回归：根目录 `bun run lint`、`bun run typecheck`，受影响包 `bun test`（`nexum-test` 仅 `bun test test/*.test.ts`，不跑 `.spec.ts`）。
- 文档：`docs/capabilities/notifications*.md` 7 份（en 默认、zh-CN、zh-TW、ja-JP、ko-KR、es、pt-BR）+ `docs/README*.md` 7 份能力表链接 + `bun run verify:docs`。
- 最终验收报告：`docs/superpowers/reviews/2026-12-21-notification-center-acceptance.md`。

---

## 3. 30 个独立子任务（C01-C30）

通用规则（对每个子任务生效）：

- 只允许修改「允许修改的文件」列出的文件；越界修改视为失败。禁止创建子代理、禁止 `git commit`。
- 各包的 `README.md` / `docs/modules/*.md` 只有在新增 npm 子路径导出时才需要同步，且必须通过 `bun run verify:docs`（本计划未新增子路径导出，默认不改这些文件）。
- 避免 `any`、避免 `else`、禁止 import alias 与星号导入、测试不在根目录运行（见 `AGENTS.md`）。
- 每个子任务完成时必须给出：修改文件清单、执行的验证命令与输出摘要、未解决事项。

| 编号 | 任务 | 依赖 | 允许修改的文件 | 产出与验证 | 越界禁止 |
| --- | --- | --- | --- | --- | --- |
| C01 | 现状勘察与实施契约 | 无 | `docs/superpowers/plans/2026-12-21-notification-center.md` | 本文件；`test -f ... && wc -l ...` | 任何源码 |
| C02 | Core 通知领域模型与 Store 契约 | C01 | `packages/nexum-core/src/notification.ts`、`packages/nexum-core/src/index.ts`、`packages/nexum-core/test/notification-domain.test.ts` | 2.2 全部常量/类型/Store 接口/错误类；`cd packages/nexum-core && bun test test/notification-domain.test.ts && bun run typecheck` | Protocol、Persistence、Server |
| C03 | Protocol 通知类型、常量与错误码 | C01 | `packages/nexum-protocol/src/index.ts`、`packages/nexum-protocol/test/notification-contract.test.ts` | 2.3 全部常量/类型/3 个错误码并入 `NEXUM_ERROR_CODES`；`cd packages/nexum-protocol && bun test test/notification-contract.test.ts && bun run typecheck` | Client、Server、Application |
| C04 | Persistence memory/file 通知 Store 与组合接入 | C02 | `packages/nexum-persistence/src/notification-store.ts`、`packages/nexum-persistence/src/composition.ts`、`packages/nexum-persistence/src/index.ts`、`packages/nexum-persistence/test/notification-store.test.ts`、`packages/nexum-persistence-memory/src/index.ts`、`packages/nexum-persistence-file/src/index.ts` | `createInMemoryNotificationStore`/`createFileNotificationStore` + `NexumPersistence.notificationStore?` + 两种组合装配 + re-export；`cd packages/nexum-persistence && bun test test/notification-store.test.ts && bun run typecheck` | SQLite/Postgres 适配器 |
| C05 | SQLite 通知存储与 schema v2 迁移 | C02、C04 | `packages/nexum-persistence-sqlite/src/database.ts`、`packages/nexum-persistence-sqlite/src/notification-store.ts`、`packages/nexum-persistence-sqlite/src/composition.ts`、`packages/nexum-persistence-sqlite/src/index.ts`、`packages/nexum-persistence-sqlite/test/notification-store.test.ts` | 2.4 SQLite 段；v0→v2 与 v1→v2 两条迁移路径 + `user_version = 2` + 组合字段；`cd packages/nexum-persistence-sqlite && bun test && bun run typecheck`（既有 sqlite 测试必须全绿） | `nexum_record` 语义、Postgres |
| C06 | PostgreSQL 通知存储与 schema v4 迁移 | C02、C04 | `packages/nexum-persistence-postgres/src/migrations.ts`、`packages/nexum-persistence-postgres/src/schema.ts`、`packages/nexum-persistence-postgres/src/notification-store.ts`、`packages/nexum-persistence-postgres/src/composition.ts`、`packages/nexum-persistence-postgres/src/index.ts`、`packages/nexum-persistence-postgres/test/notification-store.test.ts` | 2.4 Postgres 段；version 4 migration + 部分唯一索引 + 组合字段；`cd packages/nexum-persistence-postgres && bun test && bun run typecheck` | SQLite、既有 migration 1-3 的 SQL/checksum |
| C07 | Application 通知服务、事件映射与事件 Hub 包装 | C02、C04 | `packages/nexum-application/src/notification-runtime.ts`（可新增同包 `test/notification-runtime.test.ts` 的最小单元部分，但集成测试归 C25） | 2.5 全部方法、偏好语义、14 条事件映射、`createNotificationAwareEventHub`；`cd packages/nexum-application && bun run typecheck` | `src/index.ts` 装配（属 C08）、Server |
| C08 | Application 运行时装配与导出 | C07 | `packages/nexum-application/src/index.ts`、`packages/nexum-application/package.json`（仅在需要新增子路径导出时） | 2.5 装配段：`notificationStore`/`notificationService` 选项与字段、aware hub、导出；`cd packages/nexum-application && bun test && bun run typecheck` | `notification-runtime.ts` 语义、Server |
| C09 | Server 查询 API：列表/分页/筛选/未读数 + 路由接入 | C03、C08 | `packages/nexum-server/src/notification-api.ts`、`packages/nexum-server/src/index.ts` | 2.6 的 `GET /notifications`、`GET /notifications/unread-count`；`handleRequest` 解析 traceId/url 后调用统一路由函数，未匹配返回 `undefined`；`startNexumServer` 传入通知服务；`cd packages/nexum-server && bun test test/protocol-v1.test.ts && bun run typecheck` | 其他 API 分支、Client |
| C10 | Server 写接口：创建/已读/未读/全部已读/删除 | C09 | `packages/nexum-server/src/notification-api.ts` | 2.6 的 `POST /notifications`、`/read`、`/unread`、`/read-all`、`DELETE /:id`；`cd packages/nexum-server && bun run typecheck` | `src/index.ts`（除非 C09 预留的接入点不足，需在汇报中说明） |
| C11 | Server 偏好 API | C10 | `packages/nexum-server/src/notification-api.ts` | 2.6 的 `GET`/`PUT /notifications/preferences`（去重排序、`NEXUM_NOTIFICATION_PREFERENCE_INVALID`）；`cd packages/nexum-server && bun run typecheck` | 其他端点 |
| C12 | Server 鉴权、recipient 作用域与错误契约测试 | C09、C10、C11 | `packages/nexum-server/test/notification-errors.test.ts`（允许仅修复 `notification-api.ts` 缺陷） | 2.6 错误契约全量覆盖（401/403/404/405/400/偏好非法、recipientID 格式、header 与 SSE query 优先级）；`cd packages/nexum-server && bun test test/notification-errors.test.ts && bun run typecheck` | 新功能、其他包 |
| C13 | Server 通知 SSE 实时端点 | C11 | `packages/nexum-server/src/notification-api.ts`、`packages/nexum-server/src/index.ts`（仅路由接线需要时） | 2.6 SSE 段（首包、`notification.ready`、四类事件、心跳、断开取消）；`cd packages/nexum-server && bun run typecheck` | 既有 `streamEvents` 行为 |
| C14 | Server capabilities/features 通知声明与 protocol-v1 断言 | C13 | `packages/nexum-server/src/index.ts`、`packages/nexum-server/test/protocol-v1.test.ts` | 2.6 能力声明段：`features` 含 `notification`、`notification` capability、`notificationEventTypes`；`cd packages/nexum-server && bun test test/protocol-v1.test.ts && bun run typecheck` | `NEXUM_EVENT_TYPES` 语义 |
| C15 | Client SDK 通知 API | C03 | `packages/nexum-client/src/index.ts`、`packages/nexum-client/test/notifications.test.ts` | 2.7 九个方法，返回 `NexumResponse<T>`，路径与 2.6 一致；`cd packages/nexum-client && bun test test/notifications.test.ts && bun run typecheck` | Core/Server 依赖、`requestJson` 语义 |
| C16 | 前端通知状态与筛选纯函数 | C03 | `packages/nexum-test/src/notifications-state.ts`、`packages/nexum-test/test/notifications-state.test.ts` | 2.8 第一项：筛选/标签/query 构造/列表合并与删除/未读计数/reducer；`cd packages/nexum-test && bun test test/notifications-state.test.ts && bun run typecheck` | JSX、样式 |
| C17 | 前端通知中心面板：Drawer 入口、列表与筛选 | C15、C16 | `packages/nexum-test/src/notification-center.tsx`、`packages/nexum-test/test/notification-center-contract.test.ts` | 2.8 第二项的 Drawer 入口（`title="通知中心"`、`triggerClass="nav-item rail-item"`、`aria-label="通知中心"`、未读徽标）+ 列表 + 状态/分类/级别筛选；`cd packages/nexum-test && bun test test/notification-center-contract.test.ts && bun run typecheck` | `styles.css`、`main.tsx` |
| C18 | 前端已读/未读交互与乐观更新 | C17 | `packages/nexum-test/src/notification-center.tsx`、`packages/nexum-test/test/notification-center-contract.test.ts` | 单条已读/未读切换、全部已读、删除 + 乐观更新与失败回滚；`cd packages/nexum-test && bun test test/notification-center-contract.test.ts && bun run typecheck` | 新增模块文件 |
| C19 | 前端实时更新 SSE + 轮询回退 | C18 | `packages/nexum-test/src/notifications-realtime.ts`、`packages/nexum-test/src/notification-center.tsx`、`packages/nexum-test/test/notifications-realtime.test.ts` | 2.8 第三项：可注入 `EventSource`/定时器、`realtimeEnabled=false` 或 SSE 不可用时 15000ms 轮询、URL 契约；`cd packages/nexum-test && bun test test/notifications-realtime.test.ts && bun run typecheck` | `styles.css`、`main.tsx` |
| C20 | 前端加载态、空态与失败态 | C19 | `packages/nexum-test/src/notification-center.tsx`、`packages/nexum-test/test/notification-center-contract.test.ts` | 加载态（`role="status"` + `aria-live="polite"`）、空态区分「没有通知」/「筛选后无结果」、失败态（`role="alert"` + 重试）；`cd packages/nexum-test && bun test test/notification-center-contract.test.ts && bun run typecheck` | 其他文件 |
| C21 | 前端可访问性与键盘操作 | C20 | `packages/nexum-test/src/notification-center.tsx`、`packages/nexum-test/test/notification-center-contract.test.ts` | 真实 `button`、`focus-visible`、`aria-live` 公告、ESC 交给 `Drawer`；`cd packages/nexum-test && bun test test/notification-center-contract.test.ts && bun run typecheck` | `styles.css`、`main.tsx` |
| C22 | 前端样式与响应式 | C21 | `packages/nexum-test/src/styles.css`、`packages/nexum-test/test/notification-styles.test.ts` | 2.8 第四项：`.rail-badge`、`.notification-*`、明暗主题变量、窄屏响应式、`focus-visible`、`prefers-reduced-motion` 兼容；`cd packages/nexum-test && bun test test/notification-styles.test.ts && bun run typecheck` | JSX/TSX |
| C23 | 工作台侧栏导航集成 | C22 | `packages/nexum-test/src/main.tsx`、`packages/nexum-test/test/notification-navigation.test.ts` | 2.8 第五项：侧栏 `<nav class="side-nav">` 内渲染 `<NotificationCenter client={client} apiBaseUrl={apiBaseUrl} />`；`cd packages/nexum-test && bun test test/notification-navigation.test.ts && bun run typecheck` | 面板内部实现 |
| C24 | Server 通知 API 集成测试 | C09-C14 | `packages/nexum-server/test/notifications-api.test.ts`（允许修复被测缺陷，修复须在汇报中逐条说明） | 2.6 全端点 + 分页/筛选/未读 + SSE 端到端（含 header 鉴权）；`cd packages/nexum-server && bun test test/notifications-api.test.ts && bun run typecheck` | 新增端点 |
| C25 | Application 通知服务与事件桥集成测试 | C08 | `packages/nexum-application/test/notification-runtime.test.ts`（允许修复被测缺陷） | 2.5 全方法、偏好抑制、14 条映射、dedupe 不重复发事件、事件发布失败隔离、`subscribe` 取消；`cd packages/nexum-application && bun test test/notification-runtime.test.ts && bun run typecheck` | Core/Server 改动 |
| C26 | Client SDK 通知契约测试 | C15 | `packages/nexum-client/test/notifications.test.ts`（允许修复被测缺陷） | 2.7 九方法的 URL/方法/请求体/返回 envelope 与错误抛出；`cd packages/nexum-client && bun test test/notifications.test.ts && bun run typecheck` | 生成文件、Server |
| C27 | 全量回归与缺陷修复 | C24、C25、C26、C23 | 仅修复通知改动引入的回归所必需的最小文件集（须在汇报中列出每个文件与原因） | 根目录 `bun run lint`、`bun run typecheck`；受影响包 `bun test`（`nexum-test` 用 `bun test test/*.test.ts`）；`bun run verify:docs`；报告每条命令与结果 | 新增功能范围、无关重构 |
| C28 | 多语言通知能力文档 7 份 | C14 | `docs/capabilities/notifications.md`、`notifications.zh-CN.md`、`notifications.zh-TW.md`、`notifications.ja-JP.md`、`notifications.ko-KR.md`、`notifications.es.md`、`notifications.pt-BR.md` | 每份覆盖：recipientID 作用域、分类与级别、HTTP 端点表、SSE 端点与事件类型、偏好语义、错误码、能力声明、CLI/Client 用法；`bun run verify:docs` | 其他文档、`docs/README*.md` |
| C29 | 文档中心链接与文档一致性校验 | C28 | `docs/README.md`、`docs/README.zh-CN.md`、`docs/README.zh-TW.md`、`docs/README.ja-JP.md`、`docs/README.ko-KR.md`、`docs/README.es.md`、`docs/README.pt-BR.md` | 7 份能力表补通知行并链接到对应语言文件；7 份文件互相一致；`bun run verify:docs` | `docs/capabilities/*` 内容重写 |
| C30 | 最终验收与交付报告 | 全部 | `docs/superpowers/reviews/2026-12-21-notification-center-acceptance.md` | 第 4 节验收清单逐条打勾并附证据（命令、输出摘要、文件:行）；`test -f` 校验；运行根 `bun run lint` 与 `bun run typecheck` 记录结果 | 任何源码 |

### 3.1 依赖关系图

```
C01 ─┬─ C02 ─┬─ C04 ─┬─ C05
     │       │       ├─ C06
     │       │       └─ C07 ── C08 ─┬─ C09 ── C10 ── C11 ─┬─ C12
     │       │                      │                    └─ C13 ── C14 ── C28 ── C29
     │       │                      │                         │
     └─ C03 ─┼─ C15 ────────────────┼─────────────────────────┤
             │                      │                         │
             └─ C16 ── C17 ── C18 ── C19 ── C20 ── C21 ── C22 ── C23
                                                              │
C24（依赖 C09-C14）、C25（依赖 C08）、C26（依赖 C15） ── C27 ── C30（依赖全部）
```

### 3.2 每个实现类子任务的验证命令模板

```bash
cd packages/<package>
bun test <本次新增或修改的测试文件>    # 新增测试先行时必须先看到失败
bun test                               # 包内全量回归（nexum-test 例外）
bun run typecheck                      # 等价于包内 bun typecheck（tsc6 --noEmit）
```

`packages/nexum-test` 的回归命令固定为 `bun test test/*.test.ts`，不运行 `.spec.ts`（Playwright，见 1.6）。

---

## 4. 验收清单

用户原始目标逐条映射为可验证检查项；「负责」列为子任务编号。

| # | 验收项 | 可验证检查 | 负责 |
| --- | --- | --- | --- |
| 1 | 数据模型 | `nexum-core/src/notification.ts` 导出 2.2 的 7 个常量、13 个类型、`NexumNotificationStore` 全部方法与 `NexumNotificationStoreError`（`code: "invalid_cursor" \| "invalid_input"`）；`core/test/notification-domain.test.ts` 通过 | C02 |
| 2 | Protocol 契约 | `NEXUM_ERROR_CODES` 含 `NEXUM_NOTIFICATION_NOT_FOUND`、`NEXUM_NOTIFICATION_FORBIDDEN`、`NEXUM_NOTIFICATION_PREFERENCE_INVALID`；2.3 常量与类型齐全；`protocol/test/notification-contract.test.ts` 通过 | C03 |
| 3 | 持久化组合 | `NexumPersistence.notificationStore?` 存在，且 memory/file/sqlite/postgres 四种组合实际提供实例（各自 `bun test` 断言可读写） | C04、C05、C06 |
| 4 | SQLite 迁移 | 新库 `user_version = 2` 且含 `nexum_notification`、`nexum_notification_preference` 与索引；v1 库升级后 `user_version = 2`、既有 `nexum_record`/`nexum_event` 数据保留；`nexum-persistence-sqlite` 全量 `bun test` 通过 | C05 |
| 5 | PostgreSQL 迁移 | `POSTGRES_SCHEMA_VERSION = 4`；version 4 migration 含两表、`(recipient_id, dedupe_key) WHERE dedupe_key IS NOT NULL` 唯一部分索引与查询索引；checksum 校验与既有 `migrations.test.ts` 通过 | C06 |
| 6 | 幂等与去重 | 同 `recipientID + dedupeKey` 重复创建返回既有记录、不新建、不重复发 `notification.created`；`markRead`/`markUnread` 幂等；`markAllRead` 只动 unread 且匹配 filter | C02、C05、C06、C07 |
| 7 | 查询与分页 | `GET /api/nexum/notifications` 支持 status/category/severity/sessionID/cursor/limit（默认 20，最大 100，1..100 整数），返回 `{ items, nextCursor?, unreadCount, total }`，`total` 不受 cursor/limit 影响；排序 `createdAt DESC, notificationID DESC`；非法 cursor/limit 返回 400 `NEXUM_INVALID_REQUEST` | C09、C24 |
| 8 | 未读数 | `GET /api/nexum/notifications/unread-count` 返回 `{ unreadCount }`，与列表的 `unreadCount` 一致 | C09、C24 |
| 9 | 写接口 | 创建、read、unread、read-all、删除 5 类接口状态码与响应体符合 2.6；删除不存在返回 404 | C10、C24 |
| 10 | 偏好 | `GET`/`PUT /preferences` 生效：`mutedCategories`/`mutedSeverities` 抑制创建（`{ notification: null, suppressed: true }` 且不落库不发事件）；数组去重排序；未知字段/类型错误/非法枚举返回 400 `NEXUM_NOTIFICATION_PREFERENCE_INVALID`；`realtimeEnabled=false` 不影响服务端 SSE | C07、C11、C12、C24、C25 |
| 11 | 鉴权 | 配 `authToken` 时，通知端点无/错 token 返回 401 `NEXUM_AUTH_REQUIRED`；`isPublicPath` 未放行通知路径 | C12、C24 |
| 12 | recipient 作用域 | 缺省 `x-nexum-recipient` 视为 `"local"`；非法格式返回 400 `NEXUM_INVALID_REQUEST`；跨 recipient 读取/更新返回 403 `NEXUM_NOTIFICATION_FORBIDDEN`；SSE 允许 query `recipientID` 且只推送本 recipient 事件 | C09、C12、C13、C24 |
| 13 | 错误契约 | 404 `NEXUM_NOTIFICATION_NOT_FOUND`、405 `NEXUM_METHOD_NOT_ALLOWED`、400 `NEXUM_INVALID_REQUEST` 均沿用 `errorResponse` 形状（`{ errorCode, message, traceId, meta }`）；`nexum-server/test/notification-errors.test.ts` 通过 | C12 |
| 14 | 运行事件桥 | 14 条映射的 category/severity/title 与 2.5 表一致，`body` 含 sessionID，`sourceType="runtime-event"`、`sourceID=event.eventID`，`dedupeKey="${event.type}:${event.eventID}"`；`observeRuntimeEvent` 不抛错；`createNotificationAwareEventHub` 委托全部 Hub 方法且通知失败不影响事件发布；`application/test/notification-runtime.test.ts` 通过 | C07、C25 |
| 15 | 运行时装配 | `createEmbeddedRuntime` 在未注入时回退 `persistence.notificationStore` / `createInMemoryNotificationStore()`；`NexumDefaultRuntime.notificationService` 与 `notificationStore` 可用；`nexum-application` 导出服务工厂与类型 | C08、C25 |
| 16 | SSE 实时端点 | `GET /api/nexum/notifications/events` 响应头为 `text/event-stream; charset=utf-8` 与 `cache-control: no-store`；首包注释 `: nexum-notification-events-connected` + `event: notification.ready`；四类事件 data 形状符合 2.6；心跳注释 `: nexum-notification-heartbeat`（`sseHeartbeatMs ?? 15000`）；断开取消订阅 | C13、C24 |
| 17 | 能力声明 | `NEXUM_FEATURES` 含 `"notification"`；`NEXUM_CAPABILITIES` 含 `{ id: "notification", version: "1", status: "enabled", operations: [list, unread_count, create, mark_read, mark_unread, mark_all_read, delete, preferences, subscribe] }`；`/api/nexum/capabilities` 返回 `notificationEventTypes`；`protocol-v1.test.ts` 断言通过 | C14 |
| 18 | Client SDK | `nexum-client` 的 `notifications` 命名空间 9 个方法全部返回 `NexumResponse<T>`，路径/方法与 2.6 一致；`client/test/notifications.test.ts` 通过；Client 运行时不依赖 Core/Server | C15、C26 |
| 19 | 前端纯函数状态层 | `src/notifications-state.ts` 提供状态筛选、分类/级别标签、query 构造、列表合并/删除、未读计数、reducer；`test/notifications-state.test.ts` 在本包 `bun test` 下通过 | C16 |
| 20 | 前端通知中心与筛选 | `NotificationCenter` 使用现有 `Drawer`（`title="通知中心"`、`triggerClass="nav-item rail-item"`、`trigger` 含 `aria-label="通知中心"` 与未读徽标）；列表 + 状态/分类/级别筛选可用；`test/notification-center-contract.test.ts` 通过 | C17 |
| 21 | 已读未读与删除交互 | 单条已读/未读切换、全部已读、删除均可用，采用乐观更新且失败时回滚 | C18 |
| 22 | 实时更新与轮询回退 | `src/notifications-realtime.ts` 可注入 `EventSource`/定时器；SSE URL 为 `${apiBaseUrl}/api/nexum/notifications/events`；`realtimeEnabled=false` 或 SSE 不可用时 15000ms 轮询；`test/notifications-realtime.test.ts` 通过 | C19 |
| 23 | 加载/空/失败态 | 加载态 `role="status"` + `aria-live="polite"`；空态区分「没有通知」与「筛选后无结果」；失败态 `role="alert"` + 重试按钮 | C20 |
| 24 | 可访问性与键盘 | 交互元素为真实 `button`、有 `focus-visible`、有 `aria-live` 公告、ESC 由 `Drawer` 处理 | C21 |
| 25 | 样式与响应式 | `styles.css` 含 `.rail-badge` 与 `.notification-*` 规则、明暗主题变量、窄屏响应式、`prefers-reduced-motion` 兼容；`test/notification-styles.test.ts` 通过 | C22 |
| 26 | 侧栏导航集成 | `main.tsx` 在 `<nav class="side-nav">` 中渲染 `<NotificationCenter client={client} apiBaseUrl={apiBaseUrl} />`；`test/notification-navigation.test.ts` 通过 | C23 |
| 27 | 集成测试 | `nexum-server/test/notifications-api.test.ts`、`notification-errors.test.ts`、`nexum-application/test/notification-runtime.test.ts`、`nexum-client/test/notifications.test.ts`、`nexum-test/test/*.test.ts` 全部通过 | C12、C24、C25、C26 |
| 28 | 回归测试 | 根目录 `bun run lint` 与 `bun run typecheck` 通过；受影响包 `bun test` 全绿（`nexum-test` 只跑 `test/*.test.ts`，不跑 `.spec.ts`）；`bun run verify:docs` 通过 | C27 |
| 29 | 多语言文档 | `docs/capabilities/notifications.md`（en）与 `.zh-CN`、`.zh-TW`、`.ja-JP`、`.ko-KR`、`.es`、`.pt-BR` 共 7 份存在且内容覆盖 2.6/2.7 的端点、事件、偏好、错误码与能力声明 | C28 |
| 30 | 文档中心链接 | 7 份 `docs/README*.md` 能力表都包含通知行并链接到对应语言文件；`bun run verify:docs` 通过 | C29 |
| 31 | 最终验收报告 | `docs/superpowers/reviews/2026-12-21-notification-center-acceptance.md` 逐条引用可复现证据（命令 + 输出摘要 + 文件:行），并说明未完成/风险项 | C30 |

---

## 5. 契约偏差与决策记录

| # | 现状事实 | 对契约的影响 | 处置 |
| --- | --- | --- | --- |
| 1 | SQLite 组合未提供 `goalStore` 等可选字段（`sqlite/src/composition.ts:41-88`） | `notificationStore` 为可选字段时四种适配器都需提供 | 按契约强制四适配器提供（2.4），由 C05/C06 落实 |
| 2 | 400/401/405 错误码为字面量，不在 `NEXUM_ERROR_CODES`（`server/src/index.ts:307`、`:700`、`:855`） | 新增 3 个错误码必须加入 `NEXUM_ERROR_CODES`，其余保持字面量 | 2.3 + 1.8 第 2 条 |
| 3 | `RuntimeEvent.eventID` 可选（`core/src/index.ts:3331`） | `dedupeKey = "${type}:${eventID}"` 在缺失时退化并误合并 | 1.8 第 3 条：`eventID` 缺失时映射返回 `undefined`，由 C07 测试固化 |
| 4 | 既有 SSE 心跳是 `transport.heartbeat` 事件（`server/src/index.ts:4396`） | 通知 SSE 要求注释心跳 | 两套编码并存，不改既有 `streamEvents`（1.8 第 4 条） |
| 5 | `NexumClientOptions` 只有 `baseUrl`/`fetch`（`client/src/index.ts:204-207`），无 token 注入点 | 前端 SSE 在带 token 部署下无法通过 `EventSource` 携带 `Authorization` | 本计划范围内只要求 URL 正确与传输可注入；如需 token 化 SSE 另行立项，C30 在验收报告列为已知限制 |
| 6 | `nexum-test` 的 `test` 脚本是裸 `bun test`，会命中 Playwright `.spec.ts` | 回归范围必须显式排除 `.spec.ts` | 统一使用 `bun test test/*.test.ts`（1.6） |
| 7 | `handleRequest` 已有 42 个位置参数（`server/src/index.ts:805-848`） | 新增通知服务参数易错位 | C09 必须同步 `startNexumServer` 唯一调用点（`index.ts:657-698`），并在 C24 用打包/协议测试确认未错位 |
| 8 | `script/verify-nexum-docs.ts` 不校验 `docs/capabilities` 与语言齐套 | 多语言文档是否齐全不会被脚本发现 | C28/C29 在测试或脚本输出中自查 7 份文件存在，并在 C30 附 `ls` 证据 |
| 9 | Core 复核：`nexum-core/src/index.ts` 共 3733 行，`export { X } from "./*.js"` 形态 40 处，第 3596 行正是 `export { NEXUM_GOAL_STATUSES } from "./goal.js"`；整个文件 `notif` 命中 0，全仓库无 `NexumNotification*` 标识符 | 1.1 Core 行成立，Core 侧确实是「新增 `src/notification.ts` + 在 `index.ts` 导出」 | 核验通过，1.1 未改 |
| 10 | Protocol 行号复核：`NEXUM_API_PREFIX` 在 `protocol/src/index.ts:3`、`NEXUM_ERROR_CODES` 在 `:35`（29 项，类型在 `:66`）、`NEXUM_EVENT_TYPES` 在 `:92`（元素 `:114`-`:182`，`:183` 收尾）、`NEXUM_SUPPORTED_LOCALES` 在 `:6` | 1.1 与 1.7 的引用全部成立 | 核验通过，1.1/1.7 未改 |
| 11 | 2.5 表格的 14 个事件类型逐个 grep 全部命中（`protocol/src/index.ts`）：`permission.requested:114`、`plugin.failed:127`、`coding-loop.limit.reached:137`、`session.completed:138`、`session.failed:139`、`session.cancelled:140`、`run.failed:142`、`run.timeout:144`、`subagent.failed:149`、`subagent.cancelled:150`、`subagent.result.ready:152`、`workspace.integration.conflicted:179`、`workspace.cleaned:181`、`workspace.failed:182` | 无需新增事件类型，2.5 的「全部已存在」成立，`NEXUM_EVENT_TYPES` 不必改动 | 核验通过；C07 只做映射，C14 的 `notificationEventTypes` 从现有事件派生 |
| 12 | 3 个待加错误码与现有 29 项风格一致（`NEXUM_<DOMAIN>_<REASON>`，先例 `NEXUM_SUBAGENT_NOT_FOUND:52`、`NEXUM_WORKSPACE_NOT_FOUND:63`）；但 `packages/nexum-protocol/test/model-contract.test.ts:113-142` 用 `expect(NEXUM_ERROR_CODES).toEqual([...])` 精确固定了 29 个错误码的顺序与内容 | C03 加入 3 个错误码后该既有用例必然失败，而 `model-contract.test.ts` 不在 C03 的允许修改文件列表内（C03 只允许 `src/index.ts` 与 `test/notification-contract.test.ts`） | **需要主 Agent 决策**：把 `packages/nexum-protocol/test/model-contract.test.ts` 加入 C03 允许修改文件，或明确该回归由 C27 修复；第 2.3 节语义不变。已在 1.6 补充该事实 |
| 13 | `NexumPersistence` 在 `persistence/src/composition.ts:61`；可选字段共 7 个：`executionJournal? :63`、`promptQueueStore? :64`、`goalStore? :65`、`capabilityManifestStore? :66`、`workspaceLifecycle? :84`、`orchestrationStore? :85`、`atomicDelete? :86`；`createFilePersistence:127` 与 `createMemoryPersistence:180` 提供全部可选 Store 字段，但都不提供 `atomicDelete`（仅 SQLite/Postgres 提供） | 1.3 原写「均为可选，`createFilePersistence` 与 `createMemoryPersistence` 全部提供」不完整；`notificationStore?` 属「可选 Store 字段」，两种组合都必须提供 | 已修正 1.3（补齐 `executionJournal?`/`atomicDelete?`，限定为「可选 Store 字段」，补 `:63`-`:66`、`:84`-`:86` 行号） |
| 14 | `NexumEventHub`（`persistence/src/events.ts:14`）成员：`subscribe:15`、`replay:16`、`lastSequence:17`、`oldestSequence?:18`、`nextSequence:19`、`append:20`、`delete:21`、`ready?:23`，`publish` 继承自必填的 `EventSink.publish`（`core/src/index.ts:3349`）；`subscribers: Map` 在 `:62`、`historyLimit = 256` 在 `:47`、`dedupeWindow = 512` 在 `:50` | 2.5 的 `createNotificationAwareEventHub` 必须实现 8 个必填成员（含 `publish`），`oldestSequence`/`ready` 可选 | 已修正 1.4（逐项行号 + 可选性标注）；契约语义不变 |
| 15 | `persistence/src/goal-store.ts` 存在（99 行）：`createInMemoryGoalStore:8`、`createFileGoalStore:16`、内部 `createGoalStore({ read, write }):35`；`exclusive` 串行队列 `:40`、`randomUUID()` 建 ID `:53`、临时文件 + `rename` `:92-94`、`version: 1` 校验 `:80`/`:86` | 1.3 的模板引用成立，但原写 `goal-store.ts:12-95` 的起点落在内存工厂函数体内 | 已修正为 `goal-store.ts:8-95`；C04 可直接沿用该三段式结构 |
| 16 | SQLite：`SQLITE_SCHEMA_VERSION = 1`（`sqlite/src/database.ts:14`）、读取 `PRAGMA user_version`（`:23`）、版本过新抛 `schema_unsupported`（`:24-31`）、唯一迁移分支 `if (schemaVersion === 0) migrateToVersionOne(database)`（`:33`）、`migrateToVersionOne` 建 `nexum_record` 与 `nexum_event` 后写 `PRAGMA user_version = 1`（`:43-62`） | 1.3 原写 `database.ts:41` 并非迁移分支行；「只有 v0 一条路径」的结论成立；`nexum_event` 仍是唯一专用表 | 已修正 1.3（`database.ts:41` → `:33`，`database.ts:24-30` → `:24-31`） |
| 17 | SQLite 组合 `sqlite/src/composition.ts:46-76` 共 22 个字段，缺 `goalStore`、`capabilityManifestStore`、`promptQueueStore`（该文件 grep 命中 0）；PostgreSQL 组合 `postgres/src/composition.ts:45-67` 同样缺这三项 | 1.3 与 1.8 第 1 条对 SQLite 的判断成立且 Postgres 亦然；四种适配器都必须提供 `notificationStore`，可选字段不是省略理由 | 已修正 1.3 行号（`41-88` → `46-76`），并在 1.8 第 1 条补充 Postgres 现状 |
| 18 | Postgres：`POSTGRES_SCHEMA_VERSION = 3`（`migrations.ts:119`）、`POSTGRES_MIGRATIONS` 数组 `:122-134`（3 项，末项 `version: POSTGRES_SCHEMA_VERSION` 在 `:131`）、checksum 由 `createHash("sha256").update(SQL).digest("hex")` 在 `:85`/`:103`/`:116` 计算、`migratePostgresDatabase:150`（事务 + `pg_advisory_xact_lock:153` + `validateMigrationRows:166` + `applyPendingMigrations:179`）、部分唯一索引用例 `nexum_subagent_parent_idempotency` 在 `:114` | 1.1/1.3 事实成立，三处行号漂移 | 已修正 1.1（`121-134` → `122-134`、`150-165` → `150-189`）与 1.3（checksum `96-117` → `85`/`103`/`116`、唯一索引 `110` → `114`） |
| 19 | Application 装配行号全部命中：`NexumRuntimeOptions:256`、`NexumDefaultRuntime:356`、`createEmbeddedRuntime:401`、`persistence` 缺省回退 `createMemoryPersistence:408`、`eventHub = options.eventHub ?? persistence.eventHub:446`、`pluginEvents:503-514`（`...eventHub` 后包 `publish`/`append`）；`nexum-application/src` 中 `notification` 命中 0 | 1.1 成立；C07 可复用 `pluginEvents` 同款包装写法，C08 替换 `:446` 的 `eventHub` 即可覆盖全部发布路径 | 核验通过；已在 1.8 第 3 条补充该装配建议与 `append` 补 `eventID` 的证据（`persistence/src/events.ts:113`） |
| 20 | Server 行号全部命中：`NEXUM_FEATURES:163`、`NEXUM_CAPABILITIES:188`、`capabilitiesFor:2220`（只改写 `mcp`/`workspace_lifecycle` 的 status，`:2222-2228`）、`startNexumServer:539`、`authToken:542`、鉴权分支 `:655`、401 `:700`、`/api/nexum/capabilities` 响应对象 `:904-915`（`features:909`、`eventTypes:910`、`capabilities:911`）、`handleRequest:805`、`traceId`/`url` `:849-850`、`readJsonRequest:764`（`MAX_JSON_BODY_BYTES = 1_048_576` 在 `:758`）、404 兜底 `:1505`、`streamEvents:4336`（首包注释 `:4379`、`transport.heartbeat:4396`、`heartbeatMs = 15_000` 默认 `:4345`）、`jsonResponse:6333`、`errorResponse:6366`、`assertHostSecurity:6411`、`isPublicPath:6439`（只放行 `/health/live` 与 `/health/ready`）、`isAuthorizedRequest:6450`（`Bearer ` 前缀 + `timingSafeEqual`）、`sseHeartbeatMs?` 选项 `:518` | 1.1/1.2/1.4 全部成立，通知路由天然受 Bearer 保护，无需新增鉴权分支 | 核验通过；已在 1.2 补齐 `jsonResponse` 第三参数 `includeMeta = true`（`:6333`），C09 复制响应形状时须一致 |
| 21 | `handleRequest` 实际是 42 个位置参数（签名 `server/src/index.ts:805-848`，参数占 `:806`-`:847`）；唯一调用点在 `startNexumServer` 内 `:656`，实参 `:657`-`:698`（`request` 在 `:657`），调用表达式止于 `:699`；`grep handleRequest` 确认全仓库仅此 1 处调用 | C09 追加通知服务参数是 42 → 43，且必须同步 `:657`-`:698` 的实参顺序；原「41 个参数」与「调用点 `656-698`」会让 C09 错位 | 已修正 1.8 第 8 条（41 → 42、签名 `805-848`、实参 `657-698`、调用表达式 `656-699`）；**需要主 Agent 决策**：本表第 7 行仍写「41 个位置参数（`server/src/index.ts:805-849`）」与「调用点 `index.ts:656-698`」，该行属既有记录、C01 未获授权改写，请确认是否同步修订 |
| 22 | Client：`NexumClientOptions` 在 `client/src/index.ts:204-207`（只有 `baseUrl?`/`fetch?`）、`Nexum.make:248-252`、内部 `request<T>:252` 拼 `NEXUM_API_PREFIX`、`experimentalRequest:253-254`、`requestJson:794-803`（固定 `accept`/`content-type: application/json`，非 2xx 抛 `NexumClientError:235`，再以 `isEnvelope` 校验 `data` + `meta.protocolVersion`）；既有测试通过注入 `fetch` 断言请求 URL 与 body（`packages/nexum-client/test/client.test.ts:6-12`） | 1.1 与 1.8 第 5、6 条成立；`NexumClientError.code` 是字符串，3 个通知错误码可直接透传 | 已修正 1.1（`248` → `248-252`）与 1.8 第 5 条（`794-802` → `794-803`）；**需要主 Agent 决策**：本表第 5 行的 `client/src/index.ts:203-206` 实际为 `204-207`，是否同步修订 |
| 23 | 工作台：`apiBaseUrl` prop `main.tsx:86`、解析 `:90`、`Nexum.make:91`、`<aside class="app-sidebar">:1516`、`<div class="nav-rail">:1517`、`<nav class="side-nav" aria-label="主导航">:1519`、Skills 项 `RailTooltip:1528` 与 `Drawer:1529` 与 `triggerClass="nav-item rail-item":1537`、`mcpPollingTimer = setInterval(...):297`、`defaultApiBaseUrl():2753`；`drawer.tsx:26` 的 props 与 1.5 完全一致（`DrawerProps:4`，未对外导出）；`styles.css`：`:root:3`、`:root[data-theme="dark"]:3241`、`prefers-reduced-motion:2996` 与 `:3228`、`.nav-item.rail-item:193-217`、`.rail-label:227`、`.rail-dot:236`；`rail-badge` 与 `notification-` 命中 0；`EventSource` 在 `nexum-test` 的 `src` 与 `test` 均 0 命中 | 2.8 的落点全部可用，`.rail-badge`/`.notification-*` 确为新增，SSE 消费是新引入面 | 已修正 1.5（侧栏 `1516-1520` → `1516-1519`、Skills 项 `1529-1542` → `1528`/`1529`/`1537`、主题两处补 `styles.css:3`） |
| 24 | 测试约定：根 `package.json:24` 守卫 + `bunfig.toml` 的 `[test] root = "./do-not-run-tests-from-root"`；根脚本 `verify:docs:18`、`lint:20`、`typecheck:21`、`check:23`；受影响 9 个包 `test` 均为 `bun test`、`typecheck` 均为 `tsc6 --noEmit`（部分含 `typecheck:tsc`）；`nexum-test` 的 `test:smoke` 为 `bun run build && bun test test/permission.smoke.spec.ts`（`build` = `vite build`）；`protocol-v1.test.ts:20` 起的用例在 `:47` 断言 `eventTypes === NEXUM_EVENT_TYPES`、其余为 `toContain`/`find`（`:42`-`:46`）；`nexum-chat-surface/test/chat-styles.test.ts:3-4` 用 `Bun.file(...).text()` + `toContain`/`toMatch` 做静态源码断言；`goal-api.test.ts:1-16`、`goal-store.test.ts:1-11` 形态与 1.6 一致 | 1.6 与 1.8 第 7 条成立；C14 在 `:904-915` 追加 `notificationEventTypes` 不会破坏既有 `eventTypes` 断言 | 核验通过；另核实全仓库无 `packages/client`、无 `HttpApi`、根脚本无 `generate`，`AGENTS.md` 的 codegen 提示在本仓库不适用，C03/C14 无需跑生成 |
| 25 | 文档：`docs/capabilities/` 共 86 份，locale 后缀集合恰为 `.zh-CN`/`.zh-TW`/`.ja-JP`/`.ko-KR`/`.es`/`.pt-BR`（无后缀为英文），`notifications*` 命中 0；`docs/README*.md` 共 7 份，但只有 `docs/README.md`（能力表 `:42-56`）与 `docs/README.zh-CN.md`（表格 `:31-46`，行链接 `:33-46`）含能力表，`README.zh-TW/ja-JP/ko-KR/es/pt-BR.md` 各 32 行，是无能力表的简版存根，仅 `:29` 有一条 `capabilities/session.md` 链接 | 验收清单第 30 条「7 份 `docs/README*.md` 能力表都包含通知行」按现状无法直接成立：5 份存根没有能力表可加行 | 已修正 1.7 描述（写明 5 份存根现状与 `docs/README.zh-CN.md:31-46`）；**需要主 Agent 决策**：C29 验收口径是「7 份都补通知行（需为 5 份存根新建能力表）」还是「仅在已有 2 份能力表加通知行，其余 5 份保持存根」；第 2 节契约不受影响 |
| 26 | `script/verify-nexum-docs.ts`（45 行）只遍历 16 个模块的 `packages/<pkg>/README.md` 与 `docs/modules/<pkg>.md`，校验文件存在、含 npm 子路径、公开模块含 `npm install nexum-ai`、内部模块标「内部」；完全不涉及 `docs/capabilities/*` 与语言齐套性 | 1.7 结论成立：多语言齐套必须由 C28/C29 自查 | 核验通过，1.7 未改 |
| 27 | `packages/nexum-persistence/package.json:8-11` 的 `exports` 为 `"./internal/*": "./src/*.ts"` 通配；memory/file 适配器通过 `@nexum/persistence/internal/<file>` 转出（`nexum-persistence-memory/src/index.ts:3-5`、`nexum-persistence-file/src/index.ts:3-5`），`persistence/src/index.ts` 共 33 行集中转出各 `*-store.ts` | C04 新增 `src/notification-store.ts` 后无需修改 `nexum-persistence/package.json`（该文件也不在 C04 允许清单内），适配器各补一行转出即可 | 核验通过，C04 无额外阻塞 |
| 28 | `nexum-core` 已有同名概念：`subagent.ts:133` 的 `settlement.notificationID`（值由 `subagent-coordinator.ts:1143-1145` 生成 `runtime:subagent-settlement:<resultID>`），服务对象是子代理结算消息，与通知中心无关；`NexumNotification*` 与现有 `NEXUM_*NOTIFICATION*` 常量目前 0 命中 | C02 的 `NexumNotification.notificationID` 与既有字段只是同名属性、类型与用途不同，不构成冲突 | 核验通过，无需改名；若主 Agent 希望避免同名可在 C02 前调整契约（非必须） |
| 29 | 主 Agent 决策（C01 第 12 行上报）：`packages/nexum-protocol/test/model-contract.test.ts:113-142` 精确断言 `NEXUM_ERROR_CODES` 全量 29 项 | C03 加入 3 个错误码后该既有用例必然失败 | **决策：C03 的允许修改文件额外包含 `packages/nexum-protocol/test/model-contract.test.ts`**，只允许在该断言数组末尾按契约追加 3 个通知错误码，不改动其它断言。第 2.3 节语义不变 |
| 30 | 主 Agent 决策（C01 第 25 行上报）：7 份 `docs/README*.md` 中仅 `docs/README.md`、`docs/README.zh-CN.md` 有能力表，其余 5 份为 32 行存根 | 验收清单第 30 条「7 份都含通知能力表」按现状无法直接成立 | **决策：C29 对已有能力表的 2 份追加通知行；对 5 份存根，在其既有链接区（`:29` 附近）按该文件语言追加一条指向本语言能力文档的能力链接（`capabilities/notifications.<locale>.md`），不重写存根结构。** C30 验收报告须按此口径记录并说明偏差 |
| 31 | 主 Agent 决策（C01 第 21、22 行上报）：第 5 节第 5 行 `client/src/index.ts:203-206`、第 7 行「41 个位置参数（`805-849`）/调用点 `656-698`」为旧行号 | 仅为记录准确性，不影响契约 | 已就地修正为 `204-207`、`42 个位置参数（805-848）`、`657-698`；第 2 节契约逐字节未改动 |
| 32 | 多子任务并行边界（主 Agent 决策）：每个子代理在独立子会话中执行，工作目录统一为父 Agent 的 worktree 根（绝对路径见各任务提示） | 避免子 worktree 与父 worktree 基线不一致导致覆盖回退 | 所有 C02-C30 子任务必须在父 Agent 的 worktree 根内直接实施；禁止在 `.nexum/workspaces/**` 内留下成果 |
