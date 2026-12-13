# `nexum-ai/persistence/postgres`

[English](../../modules/nexum-persistence-postgres.md) · [简体中文](../../modules/nexum-persistence-postgres.zh-CN.md) · [日本語](../../modules/nexum-persistence-postgres.ja-JP.md) · [한국어](../../modules/nexum-persistence-postgres.ko-KR.md) · [Español](../../modules/nexum-persistence-postgres.es.md) · [Português (Brasil)](../../modules/nexum-persistence-postgres.pt-BR.md) · [繁體中文](../../modules/nexum-persistence-postgres.zh-TW.md)

PostgreSQL Persistence 是面向生产 Server 的持久层适配器，目标是在单个
Server 进程中支撑多个并发 Session。设置 `NEXUM_POSTGRES_URL`（或显式
`NEXUM_PERSISTENCE=postgres`）后，Application Runtime 会组装全部
PostgreSQL Store。

## 连接配置

生产环境使用部署平台环境变量或密钥管理系统注入 PostgreSQL DSN，不要提交到仓库：

```bash
NEXUM_POSTGRES_URL='postgresql://nexum_runtime:<password>@postgres.example.com:5432/nexum'
```

适配器通过 `createPostgresPersistence` 接收连接串：

```ts
import { createPostgresPersistence } from "@nexum/persistence-postgres"

const persistence = await createPostgresPersistence({
  databaseUrl: process.env.NEXUM_POSTGRES_URL,
})
```

每个 Runtime 创建一个有界连接池，不为每个 Session 创建连接。连接不可用时不会静默回退到 SQLite、File 或 Memory。连接获取、查询、事务和关闭都必须有超时，密码和完整连接串不得写入日志。

集成测试使用独立数据库，通过 `NEXUM_TEST_POSTGRES_URL` 注入，不能指向生产库或与开发 Runtime 共用可变数据。

## Schema 生命周期

用户负责创建 PostgreSQL 数据库、schema 和账号；Nexum 在 Runtime 启动时通过幂等 migration 自动创建和升级自己的表。启动流程是：检查连接、获取 migration 锁、校验版本和 checksum、执行缺失 migration，全部成功后才提供 Persistence。

用户不需要复制 Nexum 的 `CREATE TABLE` 脚本。数据库版本高于适配器支持版本时拒绝启动。如果生产 Runtime 账号没有 DDL 权限，则部署流程必须在应用启动前执行同一套 migration；Runtime 仍会校验最终版本和 checksum。

## 表清单

| 表 | 职责 |
| --- | --- |
| `nexum_schema_migrations` | 已执行 migration 的版本和 checksum |
| `nexum_session` | Session 元数据和生命周期状态 |
| `nexum_message_history` | 每个 Session 的带版本 canonical 消息快照 |
| `nexum_interaction` | Permission、Question 等交互记录 |
| `nexum_execution` | 执行状态、恢复标记和尝试次数 |
| `nexum_event_sequence` | 按 Session 分配事件序号 |
| `nexum_event` | 持久化事件历史和游标 replay |
| `nexum_session_tool_binding` | Session Tool 元数据和 revision |
| `nexum_session_skill_binding` | Session Skill binding 元数据：Session、Skill、digest、状态和更新时间 |
| `nexum_record` | 受控 JSONB 低频配置和 Memory 记录 |

`nexum_record` 用于模型配置、角色提示词、权限策略、Memory、Skill 注册、locale 和 MCP Server 配置。模型密钥使用 `credentialRef` 或外部凭据端口；MCP OAuth 凭据属于独立安全边界，普通配置读取、事件、HTTP 响应和日志都不得返回明文。

Session Skill 表是 Core `NexumSessionSkillBindingStore` Port 在适配器中的表
示。它不保存 Skill 原文、可执行函数、连接对象或凭据。

## 删除、备份和迁移边界

删除 Session 时，在一个数据库事务中清理相关热路径行（包括
`nexum_session_skill_binding`）和记录。PostgreSQL 备份或 PITR 必须包含全部
`nexum_*` 表及 `nexum_schema_migrations`。适配器不会自动迁移已有 SQLite
文件，也不允许手工编辑或降级 migration。

具体运行清单见源码包 [`packages/nexum-persistence-postgres/README.md`](../../../packages/nexum-persistence-postgres/README.md)，实现契约见 OpenSpec design。
