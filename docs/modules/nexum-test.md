# `@nexum/test` Test Workbench

[English](nexum-test.md) · [简体中文](nexum-test.zh-CN.md) · [日本語](nexum-test.ja-JP.md) · [한국어](nexum-test.ko-KR.md) · [Español](nexum-test.es.md) · [Português (Brasil)](nexum-test.pt-BR.md) · [繁體中文](nexum-test.zh-TW.md)

<!-- 内部模块 / Internal module -->

This is an internal cross-layer verification package and complete Test
Workbench, not a production Runtime or public UI package. It owns the left
navigation and management panels, and imports the public Chat Surface for the
right chat area:

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
```

The public consumer entry is `nexum-ai/chat-surface`; the complete workbench is
not published as `nexum-ai/surfaces`.

## Workbench

```sh
bun run --cwd packages/nexum-test dev
```

The workbench verifies Session creation/recovery, model and directory
configuration, Prompt, text/tool/Permission/Question/Skill/Context events,
terminal states, and recovery after refresh or restart.

On first catalog resolution, Test mode registers the non-dynamic built-in Function
Calling groups (`filesystem`, `browser.readonly`, `shell`, `orchestration`) for
each Session and registers four attachment-metadata Resolvers (`attachment`,
`dataset.csv` via CSV Resolver, JSON and document) that contribute tools only
when matching `ready` attachments exist and a data source is configured.
Function Calling no longer publishes workspace, Git or Web groups. XLSX
attachments are parsed by the Server and read through the built-in attachment
tools. Explicit groups without a configured host port return the normal stable
unavailable result.

The default local API port is `4097`. Set `NEXUM_TEST_API_PORT` to use another
port; the backend Server and Vite UI are configured with the same endpoint.

## Persistence check

The persistent POC reopens the same data directory after closing Server and
Runtime and verifies Session, model configuration, Memory, Permission Policy,
Interaction, Message, and Event recovery. Runtime data and temporary test
directories must not be committed.

```sh
cd packages/nexum-test
bun test
bun run typecheck:tsc
```

For public behavior, read [Session](../capabilities/session.md) and [Events](../capabilities/events.md).
