# Nexum test

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum test is published at `nexum-ai/test`. It provides the test boundary of the Nexum Runtime. This is an internal Test Workbench（内部模块）, not a public runtime package.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/test`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```bash
NEXUM_AI_USE=sk-... bun run dev
```

```bash
NEXUM_TEST_MCP_SCENARIO=slow bun run dev
NEXUM_TEST_MCP_SCENARIO=flaky bun run dev
NEXUM_TEST_MCP_SCENARIO=error bun run dev
NEXUM_TEST_MCP_SCENARIO=needs-auth bun run dev
```

To run the Workbench on a different local API port, set
`NEXUM_TEST_API_PORT`. The backend and the Vite UI use the same value:

```bash
NEXUM_TEST_API_PORT=4099 bun run dev
```

If the model has not produced a reasoning, text, or tool-call increment within
10 seconds, the Workbench aborts that model stream, compacts the context, and
retries the current step once. A reasoning increment counts as progress, so a
model that is actively thinking is not interrupted by this watchdog. Override
the threshold with `NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS`:

```bash
NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS=15000 bun run dev
```

The second first-increment timeout fails the run instead of retrying forever.

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-test.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
