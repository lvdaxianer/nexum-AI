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

Test mode lazily injects all built-in Function Calling Tool Groups into each
Session by default, including attachment, CSV/JSON/document, workspace, Git,
browser, web, shell, and orchestration tools. Tools without a configured host
capability return the normal stable unavailable result.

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
