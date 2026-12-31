# Nexum protocol — 버전이 있는 데이터 및 이벤트 계약
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
이 README는 Nexum의 버전이 있는 데이터 및 이벤트 계약을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.
## 설치

```bash
npm install nexum-ai
```
## 기능 설명

이 README는 Nexum의 버전이 있는 데이터 및 이벤트 계약을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

코드 예제와 프로토콜/API 이름은 그대로 유지하여 바로 복사해 사용할 수 있습니다.
## 예제

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```
## 전체 레퍼런스

전체 섹션, 매개변수 및 경계 설명은 [README.md](README.md).


## Plugin 모델 추론 프로토콜

`nexum.plugin-model.v1`은 Plugin이 모델을 호출할 때 Provider의 실제 스트림을 노출하는 방법을 정의합니다. 호스트는 Provider가 반환한 비어 있지 않은 reasoning 증분을 그대로 `plugin.model.reasoning`으로 전달해야 하며, 호스트가 만든 요약으로 대체하거나 Provider가 반환하지 않은 사고 과정을 만들어서는 안 됩니다.

수명 주기는 `plugin.model.started`, 0개 이상의 `plugin.model.reasoning`/`plugin.model.text`, 마지막의 `plugin.model.completed` 또는 `plugin.model.failed`입니다. reasoning 증분이 없으면 `reason: "not_returned"`와 함께 `plugin.model.reasoning.unavailable`을 전달합니다. 모든 이벤트에는 `pluginID`와 `invocationID`가 포함되며 `runID`, `executionID`로 상위 Loop를 추적합니다.

이 이벤트는 기존 Session 이벤트 스트림과 SSE 엔드포인트를 재사용합니다. 클라이언트는 `plugin.model.*` 타입과 `data.pluginID`로 구분하면서 메인 Agent 이벤트와 같은 화면에 표시할 수 있습니다.

관련 링크

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-protocol.md](../../docs/modules/nexum-protocol.md)
## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.
## License
MIT

## 1.4.0 새 기능 및 변경

- `NexumProtocolError`는 Core 비의존 공개 DTO(`code`, `type`, `message`, `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, `diagnostics` 등)이고 `NexumErrorPayload`는 `errorCode`와 함께 선택적 `error`를 가집니다.
- `NexumRunTerminalEventData`와 `NexumRunSettledEventData`에 `error`와 `continuationAvailable`이 추가되고 `session.recovery.pending`은 `goal_supervisor`를 지원합니다.
- `orchestration.task.updated`는 `NexumOrchestrationTaskUpdatedEventData`(`planID`, `task`, `progress`)이며 Browser 및 `BrowserInspectBatch*` 타입도 공개됩니다.

[Browser Runtime](../../docs/capabilities/browser.ko-KR.md)
