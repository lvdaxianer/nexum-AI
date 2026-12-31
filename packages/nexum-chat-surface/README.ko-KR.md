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
## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.
## License
MIT

## 1.4.0 새 기능 및 변경

- **진행 패널**: `orchestration.task.updated`로 진행 막대·개수·범례·의존성·활동·`failureCode`를 표시하고 계획이 없으면 직접 서브에이전트 진행 상황을 보여줍니다.
- **결정적 병합**: 이전 `updatedAt`을 무시하고 작업 종료 상태를 보호하며 비정상 이벤트는 무시해도 채팅을 유지합니다.
- **결과 표시**: `continuationAvailable`에 따른 재개 가능/불가 실패, `goal_supervisor` 상태, `goalVerified === true`를 구분하고 재개 불가 종료 시 타이머를 멈추며 알림을 중복하지 않습니다.

[Browser Runtime](../../docs/capabilities/browser.ko-KR.md)
