# Nexum chat-Surface — 임베드 가능한 ChatSurface UI
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
이 README는 Nexum의 임베드 가능한 ChatSurface UI을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.
## 설치

```bash
npm install nexum-ai
```
## 기능 설명

이 README는 Nexum의 임베드 가능한 ChatSurface UI을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

코드 예제와 프로토콜/API 이름은 그대로 유지하여 바로 복사해 사용할 수 있습니다.
## 예제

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
## Plugin 모델 추론 프로토콜

ChatSurface는 기본 Agent와 동일한 Session SSE 이벤트 스트림에서 Plugin 모델 이벤트를 받습니다. 모델이 반환한 추론 `delta`는 요약하거나 다시 쓰거나 만들어 내지 않고 그대로 표시합니다. `plugin.model.reasoning.unavailable`인 경우에도 가짜 사고 내용을 추가하지 않습니다.

프런트엔드 프로토콜은 `nexum-ai/chat-surface`에서 공개됩니다.

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started`는 임시 Plugin 상태를 만들고, 연속된 `plugin.model.reasoning`은 `invocationID`별로 원문 그대로 이어 붙입니다. `plugin.model.completed` 또는 `plugin.model.failed`는 해당 호출만 종료합니다. `ChatItem.pluginID`와 `ChatItem.pluginInvocationID`로 출처를 식별하며, 별도 drawer나 레이아웃 변경 없이 기존 메시지 타임라인에 표시합니다.

## 전체 레퍼런스

전체 섹션, 매개변수 및 경계 설명은 [README.md](README.md).


관련 링크

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-chat-surface.md](../../docs/modules/nexum-chat-surface.md)
## License
MIT
