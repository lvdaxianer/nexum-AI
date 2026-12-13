# Skills — プロジェクト Skill レジストリ
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の プロジェクト Skill レジストリ を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。
## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の プロジェクト Skill レジストリ を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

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
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


関連リンク

- [README.md](../README.md)
- [README.md](../docs/README.md)
- [nexum.md](../apis/nexum.md)
## License
MIT