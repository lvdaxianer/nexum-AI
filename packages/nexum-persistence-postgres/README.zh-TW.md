# Nexum persistence-Postgres — PostgreSQL 持久化
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的PostgreSQL 持久化。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。
## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的PostgreSQL 持久化。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```bash
NEXUM_POSTGRES_URL='postgresql://nexum_runtime:<password>@postgres.example.com:5432/nexum'
```

```ts
import { createPostgresPersistence } from "nexum-ai/persistence/postgres"

const persistence = await createPostgresPersistence({
  databaseUrl: process.env.NEXUM_POSTGRES_URL,
})
```
## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


相關連結

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-persistence-postgres.md](../../docs/modules/nexum-persistence-postgres.md)
## License
MIT