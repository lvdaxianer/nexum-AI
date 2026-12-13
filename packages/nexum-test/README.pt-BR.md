# Nexum test — Test Workbench interno entre camadas
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve Test Workbench interno entre camadas do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve Test Workbench interno entre camadas do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

```bash
NEXUM_AI_USE=sk-... bun run dev
```

```bash
NEXUM_TEST_MCP_SCENARIO=slow bun run dev
NEXUM_TEST_MCP_SCENARIO=flaky bun run dev
NEXUM_TEST_MCP_SCENARIO=error bun run dev
NEXUM_TEST_MCP_SCENARIO=needs-auth bun run dev
```
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-test.md](../../docs/modules/nexum-test.md)
## License
MIT