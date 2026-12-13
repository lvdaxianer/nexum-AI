# Nexum Workspace — mapa de módulos del workspace
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe mapa de módulos del workspace de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe mapa de módulos del workspace de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```text
nexum-persistence ─────> nexum-core
nexum-web ─────────────> nexum-core
nexum-integrations ────> nexum-core + nexum-web
nexum-application ─────> nexum-core + persistence + integrations + web
nexum-protocol            纯协议模型
nexum-client ──────────> nexum-protocol
nexum-server ──────────> nexum-core + nexum-application + nexum-protocol
nexum-surface-adapter ─> nexum-client
nexum-chat-surface ────> nexum-surface-adapter
nexum-cli ─────────────> nexum-surface-adapter + nexum-client
nexum-test ────────────> core + persistence + integrations + application + protocol + client + chat-surface
```

```bash
cd packages/nexum-core && bun test && bun run typecheck:tsc
cd ../nexum-persistence && bun test && bun run typecheck:tsc
cd ../nexum-integrations && bun test && bun run typecheck:tsc
cd ../nexum-application && bun test && bun run typecheck:tsc
cd ../nexum-server && bun test && bun run typecheck:tsc
cd ../nexum-protocol && bun test && bun run typecheck
cd ../nexum-client && bun test && bun run typecheck
cd ../nexum-surface-adapter && bun test && bun run typecheck:tsc
cd ../nexum-cli && bun test && bun run typecheck:tsc
cd ../nexum-test && bun test && bun run typecheck:tsc
```
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../README.md)
- [README.md](../docs/README.md)
- [nexum.md](../apis/nexum.md)
- [README.md](../docs/modules/README.md)
- [nexum-core.md](../docs/modules/nexum-core.md)
- [nexum-persistence.md](../docs/modules/nexum-persistence.md)
- [nexum-integrations.md](../docs/modules/nexum-integrations.md)
- [nexum-application.md](../docs/modules/nexum-application.md)
- [nexum-web.md](../docs/modules/nexum-web.md)
- [nexum-protocol.md](../docs/modules/nexum-protocol.md)
## License
MIT