# Nexum chat-Surface

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum chat-Surface is published at `nexum-ai/chat-surface`. It provides the chat-surface boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/chat-surface`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import type { ChatSurfaceProps } from "nexum-ai/chat-surface"
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="en-US" theme="light" title="Nexum Chat" showHeader={false} />
}
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-chat-surface.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
