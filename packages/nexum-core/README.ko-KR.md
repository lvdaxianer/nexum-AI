# Nexum core — UI 비종속 런타임 의미론
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
이 README는 Nexum의 UI 비종속 런타임 의미론을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.
## 설치

```bash
npm install nexum-ai
```
## 기능 설명

이 README는 Nexum의 UI 비종속 런타임 의미론을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

코드 예제와 프로토콜/API 이름은 그대로 유지하여 바로 복사해 사용할 수 있습니다.
## 예제

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```
## 전체 레퍼런스

전체 섹션, 매개변수 및 경계 설명은 [README.md](README.md).


관련 링크

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-core.md](../../docs/modules/nexum-core.md)
## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.
## License
MIT

## 1.4.0 새 기능 및 변경

- **통합 오류**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo`와 `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS`(30개 코드, `NEXUM_MODEL_NETWORK_ERROR`·`NEXUM_INTERNAL_ERROR` 포함)를 공개합니다. 진단 필드는 화이트리스트 방식으로 자격 증명·프롬프트·스택을 포함하지 않습니다.
- **GoalRun과 Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria`, `replayNexumGoalRun`이 영속적 GoalRun을 관리합니다. 결정은 `continue`, `recover`, `completed`, `blocked`, `cancelled`, `needs_attention`(기본 무진전 임계값 3)이며 검증 통과·증거 비어 있지 않음·동결 기준 모두 충족 시에만 완료됩니다.
- **Browser**: `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler`, `NEXUM_BROWSER_BATCH_DEFAULTS`를 제공합니다. `browser_inspect_batch`는 제한된 배치(2개, 6초, `maxActionsPerBatch` 8, 재시도 1회)로 실행되고 상태 변경 작업은 `observationID`/`revision`을 가진 단일 단계로 유지됩니다.

[Browser Runtime](../../docs/capabilities/browser.ko-KR.md)
