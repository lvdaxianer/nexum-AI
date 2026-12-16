# Nexum protocol

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum protocol is published at `nexum-ai/protocol`. It provides the protocol boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/protocol`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```

## Plugin model reasoning protocol

`nexum.plugin-model.v1` defines how a Plugin exposes a model invocation without hiding the provider stream. The host publishes the exact non-empty provider reasoning deltas as `plugin.model.reasoning`; it must not replace them with a host-generated summary or claim that reasoning exists when the provider did not return it.

The lifecycle is `plugin.model.started`, zero or more `plugin.model.reasoning` and `plugin.model.text` events, then `plugin.model.completed` or `plugin.model.failed`. If no reasoning chunk was returned, the host emits `plugin.model.reasoning.unavailable` with `reason: "not_returned"`. Every event carries `pluginID` and `invocationID`; `runID` and `executionID` preserve correlation with the parent loop.

These events use the existing Session event stream and SSE endpoint. Consumers can render them beside main Agent events and distinguish them by the `plugin.model.*` type and `data.pluginID`; no second transport is required.

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-protocol.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
