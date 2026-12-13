# Skills — registro de Skills del proyecto
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe registro de Skills del proyecto de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe registro de Skills del proyecto de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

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
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../README.md)
- [README.md](../docs/README.md)
- [nexum.md](../apis/nexum.md)
## License
MIT