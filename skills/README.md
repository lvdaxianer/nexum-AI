# Skills
English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
This README describes Nexum's project Skill registry. The package keeps its public boundary explicit and can be composed with the other Nexum runtime layers.
## Installation

```bash
npm install nexum-ai
```
## Details

This README describes Nexum's project Skill registry. The package keeps its public boundary explicit and can be composed with the other Nexum runtime layers.

Code examples and protocol/API names remain unchanged so they can be copied directly.
## Example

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
## Full reference

For complete sections, parameters, and boundaries, see [README.md](README.md).


Related links

- [README.md](../README.md)
- [README.md](../docs/README.md)
- [nexum.md](../apis/nexum.md)
## License
MIT