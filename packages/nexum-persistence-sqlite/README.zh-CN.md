# Nexum SQLite Persistence

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

SQLite Persistence 是支持事务和重启恢复的数据库实现，发布入口为 `nexum-ai/persistence/sqlite`。

```bash
npm install nexum-ai
```

```ts
import { createSqlitePersistence } from "nexum-ai/persistence/sqlite"
import { createSqliteRuntime } from "nexum-ai/application"

const persistence = await createSqlitePersistence({ databasePath: ".nexum-ai/nexum.db" })
const runtime = await createSqliteRuntime({ persistence })
```

首次打开数据库会初始化 schema；关闭后再次打开同一路径可以恢复已提交的 Session、消息、事件、交互和 Session Tool binding 元数据。数据库及 WAL 文件应限制权限，测试必须为每个 Runtime 使用独立临时数据库，不能共享开发库。binding 记录只包含 Skill/Provider/name/digest/revision/status，不包含执行函数、连接对象或凭据。

仓库内开发：`bun test --cwd packages/nexum-persistence-sqlite`、`bun run --cwd packages/nexum-persistence-sqlite typecheck`。
