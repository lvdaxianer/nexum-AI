# Nexum Persistence

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Persistence 是存储组合契约，发布入口为 `nexum-ai/persistence`。它定义 `NexumPersistence`、Store 组合和 Event Hub，不决定具体数据库或文件格式。

```bash
npm install nexum-ai
```

```ts
import type { NexumPersistence } from "nexum-ai/persistence"
import { createNexumEventHub } from "nexum-ai/persistence"

declare const persistence: NexumPersistence
const events = createNexumEventHub({ store: persistence.eventStore })
```

应用通常不直接创建契约层，而是选择 `nexum-ai/persistence/memory`、`nexum-ai/persistence/file` 或 `nexum-ai/persistence/sqlite` 后交给 `nexum-ai/application`。PostgreSQL 适配器正在实现中，目标是为生产 Server 提供有界连接池、启动 migration 和重启恢复。自定义存储实现必须保持 Core Store/Port 的一致性、错误边界和恢复语义。

`NexumPersistence.sessionToolBindingStore` 只保存 Session Tool 的 Skill/Provider/name/digest/revision/status 等元数据，不保存执行函数、连接对象或凭据。文件、内存、SQLite 和自定义适配器都通过同一个 Core Port 提供当前 binding。

`NexumPersistence.localeStore` 保存全局当前 locale。它只决定新建 Session 时读取的 Prompt Profile；Session 自身仍然保存语言快照，因此切换 locale 不会改写历史 Session。文件适配器使用 `locale.json`，SQLite 适配器使用 `settings/locale` 记录，缺失记录默认 `zh-CN`。

运行约束：契约层本身不提供重启恢复；需要恢复时选择文件或 SQLite 实现，并把数据目录放在 release 之外。

仓库内开发：`bun test --cwd packages/nexum-persistence`、`bun run --cwd packages/nexum-persistence typecheck`。
