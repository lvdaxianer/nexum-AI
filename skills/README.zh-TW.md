# Skills — 專案 Skill 註冊目錄
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的專案 Skill 註冊目錄。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。
## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的專案 Skill 註冊目錄。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```json
{
  "name": "code-review",
  "path": "/workspace/skills/code-review"
}
```

```ts
createLocalRuntime({
  skillRoot: "/var/lib/nexum",
  builtins: [{ name: "code-review", path: "/opt/nexum/skills/code-review" }],
})
```

```http
POST /api/nexum/skills/register
Content-Type: application/json

{ "name": "code-review", "path": "/workspace/skills/code-review" }
```
## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


相關連結

- [README.md](../README.md)
- [README.md](../docs/README.md)
- [nexum.md](../apis/nexum.md)
## License
MIT