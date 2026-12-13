# Nexum PostgreSQL Persistence

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

这是 Nexum 的 PostgreSQL Persistence 适配器，面向单个 Server 进程内多个并发 Session 的生产持久化场景，发布入口为 `nexum-ai/persistence/postgres`。

> 状态：可用。Runtime 启动时会检查连接、执行幂等 migration，并组装全部 PostgreSQL Store。

```bash
npm install nexum-ai
```

## 快速结论

- PostgreSQL 连接通过运行时注入，生产环境推荐使用 `NEXUM_POSTGRES_URL`。
- Nexum 表由适配器在 Runtime 启动时自动创建和迁移，用户不需要手工执行建表 SQL。
- migration 必须幂等；已执行版本不会重复执行，数据库版本高于适配器支持版本时拒绝启动。
- 连接池按 Runtime 创建，不按 Session 创建；50 个并发 Session 共享有界连接池。
- Session Skill binding 使用独立的 `nexum_session_skill_binding` 表保存安全元数据；Session Tool binding 只保存工具元数据，不保存执行函数、连接对象或凭据。

## 连接配置

### 生产环境

不要把包含密码的连接串写入仓库、README、日志或提交记录。通过部署平台的环境变量或密钥管理系统注入：

```bash
NEXUM_POSTGRES_URL='postgresql://nexum_runtime:<password>@postgres.example.com:5432/nexum'
```

Runtime 组合器使用显式配置创建 PostgreSQL Persistence：

```ts
import { createPostgresPersistence } from "nexum-ai/persistence/postgres"

const persistence = await createPostgresPersistence({
  databaseUrl: process.env.NEXUM_POSTGRES_URL,
})
```

`databaseUrl` 是适配器的唯一连接串入口。适配器不会从每个 Session 读取连接配置，也不会在连接失败时自动回退到 SQLite、File 或 Memory。

连接池和超时参数可通过 `PostgresPersistenceOptions` 调整；连接获取、查询、事务和关闭都必须有界。密码、完整连接串和驱动原始错误不得写入日志。

服务端设置 `NEXUM_POSTGRES_URL` 后会自动选择 PostgreSQL Runtime；也可以显式设置 `NEXUM_PERSISTENCE=postgres`。未设置时保持原有本地文件 Runtime 行为。

### 测试环境

集成测试使用独立的测试数据库，通过 `NEXUM_TEST_POSTGRES_URL` 注入：

```bash
NEXUM_TEST_POSTGRES_URL='postgresql://nexum_test:<password>@127.0.0.1:5432/nexum_test' \
  bun run --cwd packages/nexum-persistence-postgres test
```

测试数据库不能指向生产库，也不能与开发 Runtime 共用可变数据。测试运行需要隔离 schema 或临时数据库，并在结束后清理测试数据。

## 数据库和表

### 谁负责建表

默认由 Nexum 负责：Runtime 启动时先连接 PostgreSQL，再获取 migration 锁，创建 `nexum_schema_migrations`，按版本顺序执行缺失 migration，全部成功后才对外提供 Persistence。

用户只需要准备数据库、schema、账号和权限，不需要复制 Nexum 的建表 SQL。启动失败时不会悄悄切换到其他持久层。

生产环境也可以由发布流程提前执行同一套 migration，但应用启动仍会校验版本和 checksum；禁止绕过校验直接修改 Nexum 表结构。

### 首版表职责

| 表 | 用途 | 关键边界 |
| --- | --- | --- |
| `nexum_schema_migrations` | 记录 migration 版本、checksum、执行时间 | 版本只能递增；未来版本拒绝启动 |
| `nexum_session` | Session 元数据、状态、目录、模式和时间戳 | `id` 唯一；删除 Session 时作为关联根 |
| `nexum_message_history` | 每个 Session 的 canonical Message 快照 | 一个 Session 一行，通过 revision 实现乐观版本检查 |
| `nexum_interaction` | Permission/Question 等待项及其状态 | `request_id` 幂等；敏感展示文本按现有规则脱敏 |
| `nexum_execution` | 执行记录、状态、恢复标记和尝试次数 | `execution_id` 唯一；不承担跨进程执行租约 |
| `nexum_event_sequence` | 每个 Session 的事件序号分配行 | 只锁定当前 Session，不使用全局序号锁 |
| `nexum_event` | 事件历史和 replay 数据 | `(session_id, sequence)` 与 `event_id` 唯一 |
| `nexum_session_tool_binding` | Session 当前 Tool binding 元数据 | 不保存可执行函数、连接对象或凭据 |
| `nexum_session_skill_binding` | Session 当前 Skill binding 元数据 | 只保存 Session ID、Skill ID、digest、状态和更新时间；不保存 Skill 源文本或凭据 |
| `nexum_record` | 低频、结构变化较多的 JSONB 记录 | 通过固定 namespace 和读取上限控制范围 |

`nexum_record` 的 namespace 用于 Model Config、Role Prompt、Permission Policy、Memory、Skill Registration、Locale 和 MCP Server 配置。模型密钥使用 `credentialRef` 或外部凭据端口；MCP OAuth 凭据必须走独立凭据边界，普通配置读取、事件、HTTP 响应和日志不得返回明文。

### Session 删除

删除 Session 时，适配器在一个数据库事务中清理 Session、消息、交互、执行、事件序号、事件、Session Tool binding、Session Skill binding 以及属于该 Session 的记录。事务失败则整体回滚，其他 Session 不受影响。

## 启动、迁移和关闭顺序

1. 读取并校验连接配置，建立有界连接池。
2. 执行 `SELECT 1` 等连接检查；失败则 Runtime 启动失败。
3. 获取 migration 锁，校验已执行 migration 的版本和 checksum。
4. 在事务中创建或升级 Nexum 表、约束和索引。
5. 释放 migration 锁，组装所有 `NexumPersistence` Store，包括 Session Skill binding Store。
6. Runtime 关闭时停止接收新数据库操作，等待有限时间内的进行中操作，再关闭连接池。

Migration 不删除用户数据，不把 SQLite 文件自动迁移到 PostgreSQL，也不在事务中执行模型调用、工具调用或网络请求。

## PostgreSQL 权限

首次自动建表的账号至少需要连接数据库、使用目标 schema 并创建表/索引的权限。生产环境建议把“执行 migration”的账号与“运行 Runtime”的账号分开：

- migration 账号：`CONNECT`、目标 schema 的 `USAGE` 和 `CREATE`，以及迁移所需的表/索引权限；
- Runtime 账号：只授予 Nexum 表所需的 `SELECT`、`INSERT`、`UPDATE`、`DELETE` 和必要的 sequence 权限。

如果 Runtime 使用无 DDL 权限的账号，部署流程必须在启动前完成 migration；版本和 checksum 校验仍由 Runtime 执行。

## 备份与回滚

使用 PostgreSQL 的标准备份、PITR 或云厂商快照保护 Nexum 数据。备份必须包含 `nexum_schema_migrations` 和全部 `nexum_*` 表。回滚应用版本前先确认旧适配器支持当前 schema；不要手工删除 migration 记录或降级表结构。
