# Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [문서](docs/README.md) · [빠른 시작](QUICKSTART.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**UI 비종속 · 프로토콜 우선 · 조합 가능**

Nexum은 UI에 종속되지 않고 프로토콜을 우선하며 조합 가능한 Agent Runtime입니다. 런타임 의미론, 환경 어댑터, 애플리케이션 구성, 네트워크 프로토콜, 사용자용 Surface를 분리하므로 하나의 Agent를 Web, Desktop, TUI, CLI 또는 사내 애플리케이션에서 재사용할 수 있습니다.

Nexum은 특정 UI에 묶인 완성형 채팅 제품도 아니고 모든 기능을 하나의 거대한 `Agent` 클래스에 담는 프레임워크도 아닙니다. 합리적인 기본 구성을 제공하면서 모델, 스토리지, Host, MCP 연결, 프로토콜 클라이언트, UI를 교체할 수 있습니다.

### 추상화가 핵심입니다

의미론, 스토리지, 모델, 프로토콜, UI 등 모든 관심사는 교체 가능한 Port 뒤에 있습니다. 프레임워크를 fork하는 대신 경계에서 구현을 선택해 Runtime을 조합합니다.

![Nexum 라이브 데모: 권한 승인, Goal 모드, 병렬 서브에이전트](docs/assets/readme/goal-permission-subagents.gif)

실제 워크벤치 녹화: 도구 호출이 구조화된 권한 승인을 기다리며 일시 중지되고, 이어서 Goal
모드가 병렬 서브에이전트를 자율 실행해 결과를 수집합니다 — 모두 임베드 가능한
ChatSurface로 렌더링됩니다. [MP4 버전](docs/assets/readme/goal-permission-subagents.mp4).

## 주요 기능

![Nexum의 서브에이전트: 부모 Agent가 코드 리뷰와 스모크 테스트를 두 자식 Session에 병렬 위임](docs/assets/readme/subagent-demo.gif)

한 번의 녹화로 전체 흐름을 볼 수 있습니다. 메인 Agent가 추론하고, 독립적인 두 자식 Session에 작업을 위임하며, 실시간 상태를 추적한 뒤 최종 결과를 수집합니다. 모두 임베드 가능한 ChatSurface로 렌더링됩니다. [MP4 버전](docs/assets/readme/subagent-demo.mp4).

- **조합을 중심으로 설계** — Core, Persistence, Integrations, Application, Protocol/Surface의 다섯 계층이 교체 가능한 Port 뒤에 있습니다. 런타임 의미론을 건드리지 않고 모델, 스토리지, 전송 또는 UI를 교체할 수 있습니다. [모듈 경계](#모듈은-어떻게-나뉘는가)를 참고하세요.
- **병렬 서브에이전트** — 메인 Agent는 `subagent`, `subagent_fork`, `subagent_collect`로 독립적인 작업을 자식 Session에 위임합니다. ChatSurface는 자식 상태, 읽기 전용 transcript, 수집된 결과를 실시간으로 보여 줍니다. [서브에이전트 사용](QUICKSTART.md#use-subagents)을 참고하세요.
- **재시작 후에도 유지되는 Session** — durable inbox와 순서가 있는 이벤트 로그, SSE cursor를 이용해 충돌·연결 끊김·배포 후에도 `lastSequence`에서 재개합니다.
- **Core가 강제하는 권한** — 위험한 도구 호출은 프롬프트에 의존하지 않고 구조화된 승인 프로토콜로 일시 중지하고 재개할 수 있습니다.
- **필요할 때 로드되는 Tools와 Skills** — Skill 기반 레이지 Function Calling으로 Session 단위 도구 카탈로그를 사용하며 MCP, HTTP, 로컬 JavaScript 함수가 하나의 `NexumToolBinding` 계약을 공유합니다. Skill, Function, Workflow, 수명 주기 Hook을 하나의 `@plugin` 활성화로 묶은 1급 Plugin 패키지와 내장 requirement orchestration Plugin을 제공합니다.
- **Browser Runtime 듀얼 모드** — 선택적으로 켜는 `normalized` 표준 Browser Contract와 MCP `passthrough`를 지원하고, 명시적으로 선택하는 네 가지 어댑터(`playwright-mcp`, `chrome-devtools`, `browser-use-mcp`, `browserbase`)와 한도·예산이 있는 적응형 `browser_inspect_batch` 일괄 검사를 하나의 공유 MCP Registry 위에서 제공합니다.
- **모델 선택의 자유** — HTTP로 런타임 모델 레지스트리를 갱신하고, 이미지와 문서를 2단계 멀티모달 파싱으로 처리합니다.
- **하나의 패키지, 모든 Surface** — `npm install nexum-ai` 후 애플리케이션에 `ChatSurface`를 임베드하거나 같은 Runtime으로 CLI, TUI, HTTP/SSE를 제공할 수 있습니다.

## 핵심 개념

- **Skill 기반 레이지 Function Calling** — Session 단위로 카탈로그를 해석하고 Provider는 필요 시점까지 지연
- **1급 Plugin 패키지** — `@plugin` 일괄 활성화로 Skill·Function·Workflow·Hook을 해제하고 오케스트레이션 Plugin 내장
- **복구 가능한 오케스트레이션 수명 주기** — Plugin의 검증된 계획을 Runtime이 받아 Run/Task/Dispatch/Outbox와 격리된 child Session을 영속화하고 각 `WorkerDone`을 검증합니다. 각 child settlement 뒤 부모 Session을 자동으로 깨우며, 부모 모델 라운드 종료를 목표 완료로 간주하지 않습니다. 최대 8개 병렬 barrier와 증거가 있는 종단 상태를 모두 충족할 때까지 계속하고, 중복 settlement·재시작 복구·취소도 멱등적으로 수렴합니다. 완료된 작업은 명시적인 `integrate` 또는 `cleanup` 전까지 review-ready로 유지합니다.
- **Durable Inbox** — 실행 전 수신을 영속화하고 `lastSequence`부터 크래시 후에도 재개
- **프로토콜 강제 권한** — 위험 호출은 Core가 일시 정지하고 구조화된 승인을 대기
- **Goal Mode** — Session 단위로 켜는 감독형 자율 실행. Permission과 Question을 자동 처리하고 영속화된 GoalRun은 검증 증거로 수렴합니다. 일반 질의응답은 목표 루프에 들어가지 않으며 OS/Host/Sandbox 하드 경계도 유지합니다

## 왜 Nexum인가

대부분의 Agent 프레임워크는 채팅 루프만 제공하고 복구, 권한, 도구, UI 통합은 사용자가 직접 구현해야 합니다. Nexum은 이러한 요소를 조합 가능한 런타임 의미론으로 제공합니다.

| 관심사 | 일반적인 Agent 프레임워크 | Nexum |
| --- | --- | --- |
| 작업 중 충돌 또는 재시작 | 메모리의 루프 상태가 사라짐 | durable inbox와 순서가 있는 이벤트 로그에서 `lastSequence`로 복구 |
| 위험한 도구 호출 | 프롬프트 수준의 가드레일 | Core가 강제하는 권한 정책과 승인 프로토콜 |
| 도구 노출 | 매번 모든 도구를 프롬프트에 포함 | Session 단위 도구 카탈로그와 지연 로드 Provider |
| UI 통합 | 프레임워크가 소유한 UI | UI 비종속 프로토콜, 임베드 가능한 `ChatSurface` |
| 모델 전환 | 코드 변경과 재배포 | HTTP로 갱신하는 런타임 모델 레지스트리 |

### 조합을 위한 설계

- Core, Persistence, Integrations, Application, Protocol/Surface의 다섯 계층은 각각 교체 가능한 Port 뒤에 있습니다.
- 프로토콜 우선: 버전이 있는 `nexum.runtime.v1` 계약을 사용하며 Client는 Core나 Server가 아니라 Protocol에 의존합니다.
- 하나의 Runtime으로 Web, Desktop, TUI, CLI 또는 사내 애플리케이션을 지원합니다.

### 재시작 후에도 유지되는 Session

- 입력은 실행 전에 복구 가능한 Session inbox에 durable하게 수용됩니다.
- 순서가 있는 이벤트와 SSE cursor로 연결이 끊기거나 재시작해도 `lastSequence`에서 재개합니다.
- Context compaction은 복구 가능한 요약을 만들고 Permission과 Question은 결정이 도착할 때까지 실행을 일시 중지합니다.

![워크벤치의 권한 승인](docs/assets/readme/en-permission.png)

### 필요할 때 로드되는 Tools
- 첨부 메타데이터는 Tool Resolver Chain으로 도구를 온디맨드 제공하는 데도 쓰입니다: 호스트가 `NexumToolResolver`를 명시적으로 등록하면(`toolResolvers` 또는 `runtime.registerToolResolver`) Runtime이 매 모델 요청 전 Session별 격리된 binding을 해석합니다(사전 빌드 Factory에는 `dataSource`가 필요하며 import만으로 주입되지 않습니다)
- 기본 작업 공간 도구는 `read`/`write`/`delete`/`list`/`search`이며(`edit`는 호환 실행 별칭일 뿐), 호스트 내장 도구 이름이 같은 이름의 Function Calling 도구보다 우선합니다

- Skill은 frontmatter에 필요한 도구를 선언하고 Host Provider는 Session이 도구 카탈로그를 해석할 때까지 지연 로드됩니다.
- 모델에는 현재 Session에 필요한 도구만 표시되며 Skill 변경은 다음 모델 요청에 적용됩니다.
- MCP, HTTP, 로컬 JavaScript 함수는 권한·타임아웃·취소 경계를 포함한 동일한 `NexumToolBinding` 계약을 공유합니다. 1급 Plugin 패키지는 Skill, Function, Workflow, 수명 주기 Hook을 하나의 `@plugin` 활성화로 묶고, 내장 requirement-orchestration Plugin이 요구사항을 병렬 서브에이전트로 분해하며 Plugin 모델 추론을 UI에 실시간 스트리밍합니다.

![검증된 Skill 레지스트리](docs/assets/readme/en-skills.png)

### 모델 선택의 자유

- 런타임 모델 레지스트리를 HTTP로 갱신하고 기능을 탐색하며, 설정 가능한 retry와 backoff를 갖춘 안정적인 오류 코드를 사용합니다.
- 2단계 멀티모달 파이프라인에서 vision model이 이미지를 먼저 파싱하고 task model이 이를 전달받습니다. DOCX, PDF, CSV, XLSX는 로컬에서 파싱합니다.
- 전역 role prompt와 Session별 prompt를 분리해 조합합니다.

![멀티모달 parser가 포함된 런타임 모델 설정](docs/assets/readme/en-model.png)

### 하나의 패키지, 모든 Surface

- `npm install nexum-ai` 한 번으로 설치하고 타입이 있는 ESM subpath에서 필요한 것만 import합니다.
- 임베드 가능한 `ChatSurface`는 컨테이너 반응형 배치, 라이트/다크 테마, CSS 변수 재정의를 지원하고 고정 페이지 레이아웃을 강제하지 않으며 Session별 Goal mode 체크박스를 제공합니다. Goal mode는 Permission과 Question을 자동 처리하고 목표 완료에 검증 증거를 요구하며 OS·Host·Sandbox 하드 경계를 유지합니다.
- CLI, TUI, HTTP/SSE Server를 같은 Runtime에서 제공합니다.

### Browser Runtime: 듀얼 모드와 일괄 페이지 검사

Browser는 명시적 옵트인 모듈입니다. `browser`를 설정하지 않으면 Runtime은 Browser Session, Browser Tool, 추가 MCP 연결을 만들지 않습니다. MCP-backed Adapter와 Passthrough는 Application이 주입한 동일한 MCP Registry를 공유합니다.

- **`normalized`와 `passthrough` 분리**: `normalized`는 `browser.adapterRegistry`와 `browser.adapterSelection: { adapterID, mode: "normalized" }`로 고른 Adapter의 선언된 capability에 해당하는 `browser_*` 도구만 모델에 노출하고, 선택한 Server의 원시 MCP 도구는 카탈로그에서 제외합니다. `passthrough`(`browser.passthrough: { serverID, scope? }`)는 표준 mapping이 없거나 공급업체 고유 기능이 필요한 Server의 원시 `mcp__...` 도구를 `serverID`와 선택적 `scope`로 전달합니다. Passthrough 호출은 `mcp.call`과 리소스 `mcp://<server>/<tool>`로 정규화되어 권한 정책을 통과하며, Session binding 격리를 유지합니다.
- **네 가지 Normalized 어댑터**: `playwright-mcp`, `chrome-devtools`, `browser-use-mcp`, `browserbase`(`nexum-ai/integrations`의 `createPlaywrightMcpBrowserAdapter`, `createChromeDevToolsBrowserAdapter`, `createBrowserUseMcpBrowserAdapter`, `createBrowserbaseBrowserAdapter`). Adapter는 호스트만 선택할 수 있고 모델이 Provider를 바꿀 수 없으며, 실패 시 다른 Provider나 로컬 브라우저로 조용히 fallback하지 않습니다.
- **제한된 진단·요청과 안전한 로그인**: Console/Network 도구는 한도와 마스킹이 적용된 요약(최대 500건, 텍스트 최대 8 KiB)을 반환합니다. `browser_request`는 HTTP(S) 메서드, body(≤64 KiB), 타임아웃(≤30초)을 제한하고 Header를 마스킹합니다. `browser_login`은 `credentialRef`만 받으며 실제 자격 증명은 호스트 Credential 경계에서 해석됩니다. Browser Session은 workspace와 선택적 owner Session에 묶이고, owner Session 삭제나 Runtime 종료 시 멱등적으로 정리됩니다.
- **`browser_inspect_batch` 독립 URL 일괄 검사**: 선택한 Adapter가 `browser.navigate`와 `browser.observe`를 모두 명시한 경우에만 Tool catalog에 나타납니다. 순서대로 `navigate -> observe`를 실행하고 Core의 적응형 스케줄러가 배치 경계(기본값: 배치당 최대 2개 항목, 6초 시간 예산, 8 admission cost, 실패 항목당 최대 1회 추가 재시도)를 제어합니다. 한 번에 최대 32개 URL(각 URL 최대 2048자)을 처리하고 항목별 `completed`/`failed`/`pending`과 전체 `completed`/`partial`/`failed`를 반환합니다. 한 항목 실패가 다른 결과를 버리지 않으며 URL의 사용자 이름·비밀번호·민감 쿼리·Fragment는 마스킹됩니다. 클릭, 입력, 키 누름, 로그인 같은 상태 의존 동작은 최신 `observationID`와 `revision`을 가진 단일 스텝 도구로 유지됩니다.

전체 설정, 라이프사이클, 보안 경계는 [Browser Runtime](docs/capabilities/browser.ko-KR.md)를 참고하세요.

## Nexum과 Pi, OpenCode, Claude Code 비교

Pi, OpenCode, Claude Code는 바로 설치해 사용하는 terminal-first coding Agent입니다. Nexum은 자체 Agent 제품을 만드는 팀을 위한 **임베드 가능하고 프로토콜 우선인 Agent Runtime**이며, 같은 Runtime에서 CLI, TUI, ChatSurface도 제공합니다. 아래 표는 2026년 말 공개 문서를 기준으로 정리했습니다.

| 항목 | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 핵심 목적 | UI 비종속 Agent Runtime + 임베드 UI | 최소한의 자가 확장형 Agent Harness | 기능이 완성된 오픈소스 coding Agent | 다듬어진 상용 coding Agent |
| 라이선스와 비용 | MIT. 모델 키는 직접 제공 | MIT. 모델 키는 직접 제공 | MIT. BYOK, 로컬 모델 또는 Zen/Go | 클로즈드 소스. Claude 구독 또는 API 사용량 과금 |
| 모델 지원 | OpenAI(Responses), Anthropic(Messages), DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, Gemini의 공식 어댑터 9개와 모델 프리셋 50개 내장. Provider Catalog, 커스텀 호환 엔드포인트와 HTTP 핫 업데이트 지원 | 15+ Provider. 세션 중 모델 전환 지원 | Models.dev를 통한 75+ Provider 및 로컬 모델 | Anthropic Claude(API, Bedrock, Vertex) |
| 임베딩과 Surface | HTTP/SSE 프로토콜, `ChatSurface` Web Component, CLI/TUI | TUI, print/JSON, RPC, Node 인프로세스 SDK | TUI, Web/Desktop, IDE/ACP, `@opencode/client` | CLI, IDE 확장, headless `-p`, Claude Agent SDK(TS/Python) |
| Tools·MCP·Skills | Skill 기반 레이지 Function Calling(Session 단위 카탈로그, Provider는 해석 시점까지 지연). MCP + OAuth. Skills. 선택형 웹 검색/가져오기. 1급 Plugin 패키지(Skill + Function + Workflow + Hook + Loop Hook). `@plugin` 활성화와 자연어 라우팅 지원. 내장 requirement-orchestration Plugin. Plugin 모델 추론을 UI에 실시간 스트리밍 | 4개 기본 도구(`read`/`write`/`edit`/`bash`). TS 확장 + Skills. 내장/확장 MCP | 전체 도구 세트, MCP, Skills, 플러그인 | 전체 도구 세트, MCP, Skills, Hooks, 플러그인 |
| 서브에이전트 | `subagent`, `subagent_fork`, `subagent_collect`와 라이브 UI 내장. requirement-orchestration Plugin이 요구사항을 병렬 자식 Session으로 분해. 지속형 오케스트레이션 라이프사이클: WorkerDone 정산 지속화, 8 자식 작업 완료 배리어, 멱등 복구/재시작, 정산 후 부모 Session 재개 | 기본 미탑재. 확장/패키지로 추가 | 내장 메인 Agent + 백그라운드 서브에이전트 | 내장 서브에이전트, fork 서브에이전트, Agent Teams |
| 권한과 복구 | Core 강제 승인. durable inbox + 순서가 있는 이벤트 로그(`lastSequence`) | 기본 승인 팝업 없음. 트리형 JSONL 세션(`/tree`) | 권한 규칙, Build/Plan 모드, 로컬 세션 스냅샷 | 세밀한 권한, Hooks, Worktree, `/rewind` |
| 런타임과 저장 | Bun `>=1.4.4`. Memory, File, SQLite 또는 PostgreSQL 포트 | Node.js. 로컬 JSONL 세션 트리 | 클라이언트/서버(Bun) + 로컬 영속성 | Node.js. 로컬 + 클라우드 세션 |
| 멀티모달 | 어댑터 네이티브 Vision 입력 + 선택형 2단계 Vision 파싱. DOCX, PDF, CSV, XLSX 로컬 파싱 | 선택한 모델을 통한 이미지 입력 | 선택한 모델을 통한 이미지/PDF 입력 | Claude에 최적화된 이미지/PDF 입력 |
| **장점** | 명확한 5계층 포트 구조. 임의의 UI/언어로 구동 가능한 버전 관리 프로토콜. 바로 임베드 가능한 `ChatSurface`. 공식 모델 어댑터 + Provider Catalog. 충돌 복구가 있는 교체형 DB 영속성. Core 강제 권한. 1급 Plugin 패키지와 수명 주기 Hook(내장 requirement orchestration: 지속화된 WorkerDone 배리어, 멱등 정산) | 4개 도구와 짧은 프롬프트로 토큰 오버헤드를 최소화. TS 확장으로 즉석에서 자체 수정하고 npm/git 패키지로 공유. 트리형 세션 분기. 유연한 TUI/RPC/SDK | 동급 최대 오픈소스 생태계. 75+ Provider와 로컬 모델. 성숙한 TUI, Web, Desktop, IDE/ACP. 클라이언트/서버 구조. Agent, 서브에이전트, MCP, Skills 내장 | Claude 모델과의 밀접한 공동 최적화. Hooks, Skills, Worktree, rewind, Agent Teams가 세련됨. 공식 TS/Python Agent SDK. 강력한 IDE/CI 통합 |
| **단점** | 1.0으로 생태계는 아직 작음. Runtime/Server/CLI는 Bun 필요(Node.js 서버 미지원). Provider 카탈로그가 OpenCode보다 작음(공식 9곳, 모델 50개 vs 75+). 터미널 UI는 실용 위주 | 서브에이전트와 Plan 모드가 기본 미탑재. 권한 게이트/샌드박스가 기본 없음(확장 필요). 다중 클라이언트 서비스 백엔드가 아닌 로컬 JSONL 저장. 임베드 웹 채팅 UI 없음 | 가벼운 임베드 채팅 라이브러리가 아닌 전체 제품 Monorepo. 2.0 같은 메이저 업그레이드에서 서버 API가 깨질 수 있음. 모듈/저장소 교체가 Nexum의 포트 방식보다 경직됨 | 클로즈드 소스이며 Anthropic 모델에 종속. 임의의 OpenAI 호환 또는 로컬 모델 불가. 유료 플랜 또는 API 예산 필요. Runtime이 개방형 중립 프로토콜이 아님 |
| **적합한 대상** | 임베드 채팅 UI, 버전 관리 프로토콜, 교체형 DB, durable 복구가 필요한 자체 Web/Desktop/사내 Agent 제품 구축 | 프롬프트 오버헤드를 최소화하면서 TypeScript로 자유롭게 수정할 수 있는 터미널 하네스를 원하는 개발자 | 일상적인 터미널, IDE, Desktop 작업에 쓸 성숙하고 모델 비종속적인 오픈소스 coding Agent | Anthropic Claude를 전면 도입해 가장 완성도 높은 엔터프라이즈 Agent를 바로 쓰려는 팀 |

## 왜 Nexum이라는 이름인가

`Nexum`은 “연결” 또는 “결합”을 뜻합니다. Agent 의미론, 환경 능력, 프로토콜, 상호작용 Surface를 연결하는 Runtime입니다. 특정 UI나 Agent 유형이 아니라 이 구성 요소들을 조합하고 재사용하는 것이 목적이므로 이름은 단순히 Nexum입니다.

## 빠른 시작

`npm install nexum-ai`로 패키지를 설치한 뒤 Runtime을 조합하거나 Web 애플리케이션에 `ChatSurface`를 임베드하세요. 설치, 모델 설정, 권한, prompt, 서브에이전트와 구성 예시는 **[Quick Start Guide](QUICKSTART.md)**를 참고하세요.

### Goal Mode로 Session 생성하기

Session 생성 시 `goalMode: true`를 전달하면 Goal mode가 즉시 활성화됩니다.
필드를 생략하면 기본값은 `false`입니다.

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode는 감독형 실행이며 모델이 “완료”라고 말한다고 끝나지 않습니다. 영속화된 Goal, 명시적 `successCriteria`, 구조화된 오케스트레이션 인수 조건 또는 미완료 하위 작업이 있으면 Runtime은 admission 시 하나의 영속 `GoalRun`을 만들어 계속 사용합니다(`objective`와 `criteria[]`를 동결하고 `evidence[]`는 검증 경계가 반환하는 구조화된 사실만 접수). 검증 통과, 증거 비어 있지 않음, 모든 동결 조건 충족 시에만 `session.completed`가 허용되며, 미완료·복구 가능 작업은 같은 GoalRun으로 자동 재개합니다. 진전 없음이 반복되면 `needs_attention`이 되고 취소나 복구 불가능한 실패는 자동 재개를 멈춥니다.

영속 Goal이 없는 일반 질의응답은 답변 후 바로 종료되며 목표 자동 반복으로 들어가지 않습니다. 기본 Workbench에서도 일반 Prompt 앞에 실행되던 암묵적 의도 분류 모델 호출이 제거되어 입력이 바로 메인 모델로 들어갑니다(requirement-orchestration Plugin은 그대로 제공되며 호출자가 명시적으로 켤 수 있습니다). Goal mode에서는 합리적으로 추론 가능한 선택을 기본값으로 적용하고 구조화 Question을 자동 답변하며, “실행을 시작할까요?” 같은 계획 확인은 이미 실행 권한이 부여된 것으로 보고 첫 단계를 바로 실행합니다. 되돌릴 수 없는 외부 영향, 명시적 안전 경계, 추론할 수 없는 핵심 비즈니스 규칙은 사용자 입력을 기다릴 수 있고 OS/Host/Sandbox 하드 경계도 그대로 유지됩니다.

종료 이벤트는 `continuationAvailable`(`run.failed`, `session.failed`, `run.settled`)로 안전하게 재생할 수 있는 컨텍스트가 있는지 알립니다. ChatSurface는 사용자 입력 대기, 권한 대기, 복구 중, 재개 가능 실패, 재개 불가 실패와 각 Goal 감독 사유를 구분해 표시하고, 더 진행할 수 없는 종료 상태에서 작업 타이머를 멈춥니다.

## Nexum이 해결하는 문제

Agent 애플리케이션에는 서로 다른 속도로 변하는 여러 관심사가 있습니다.

- coding loop, Session, context compaction, 권한, Skills 같은 런타임 의미론
- 모델, 파일, Shell, 데이터베이스, 이벤트, MCP 같은 환경 능력
- HTTP, SSE, 프로세스 내 호출 같은 전송 경계
- Web, Desktop, TUI, CLI 또는 업무 시스템 같은 표현 Surface

Nexum은 이 요소들을 독립적으로 이해하고 교체할 수 있도록 합니다. Core는 의미론을 소유하고, Persistence와 Integrations는 환경 능력을 제공하며, Application은 Runtime을 조합하고, Protocol/Client/Server는 외부 경계를 노출하며, Surface는 상태를 렌더링합니다.

### 구조화된 오류·작업 진행 패널·권한 경계

- **타입화된 오류 계약** — Core는 `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo`와 `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS`를 내보냅니다(예: `NEXUM_MODEL_NETWORK_ERROR`, 기본값 `NEXUM_INTERNAL_ERROR`). 종료 이벤트는 `failureCode`와 함께 `error`를 담고 HTTP 오류 본문도 `errorCode`, `message`, `traceId` 외에 `error`를 포함할 수 있습니다. `NexumClientError.error`는 자격 증명·프롬프트·스택 없이 안전한 진단과 재시도/복구 여부 및 복구 동작을 제공합니다.
- **Goal 결과와 계속 실행** — `session.recovery.pending`은 감독된 계속 실행을 `recovery: "goal_supervisor"`로 표시하고, 검증된 완료는 `session.completed`와 `data.goalVerified === true`일 때만 발생합니다. `run.failed`, `session.failed`, `run.settled`의 `continuationAvailable`이 안전한 재개 가능 여부를 나타냅니다. 기본 Workbench의 일반 프롬프트는 더 이상 암묵적 의도 분류 모델을 호출하지 않습니다.
- **작업 진행 상황 패널** — `orchestration.task.updated`는 `{ planID, task, progress }`를 전달합니다. ChatSurface는 접을 수 있는 진행 막대와 작업별 상태·의존성·활동·실패 요약을 보여주고, 오케스트레이션 계획이 없으면 직접 서브에이전트 진행 상황을 표시합니다. 오래된 스냅샷은 최신 상태를 덮어쓰거나 종료 작업을 되살리지 않습니다.
- **전체 접근 권한 규칙** — 명시적 전역 `{ action: "*", resource: "*", effect: "allow" }` 규칙은 위험 도구를 `ask`로 낮추지 않고 허용하지만 명시적 `deny`가 우선합니다. OS, Host, Sandbox 하드 경계는 그대로 유지됩니다.

## Nexum으로 할 수 있는 일

- 스트리밍 coding loop, 도구 호출, 결과, 계속 실행, 종료 상태
- Session 생성, 복구, 업데이트, 취소, 계속 실행, 동시성 경계
- 복구 가능한 Session queue를 통한 durable prompt admission
- 권한 검사를 갖춘 파일, Shell, workspace, Host 기능
- 구조화된 Question, Permission 요청, 안전한 상호작용 일시 중지
- project context, message history, context budget, compaction, recovery
- Skill 탐색, 등록, 검증, 호출, 업데이트 이벤트
- OpenAI-compatible model, 모델 설정, capability probe, Provider catalog
- MCP Server 등록, discovery, 호출, OAuth lifecycle 제어
- 선택형 Browser Runtime(`normalized`/`passthrough` 듀얼 모드, 호스트가 선택하는 4개 어댑터, 제한된 진단·요청과 `credentialRef` 로그인, 적응형 `browser_inspect_batch`)
- 교체 가능한 Memory, Persistence, Event, Protocol Port
- JSON envelope, capabilities, ordered events, SSE 전달, stable errors, restart recovery

이 기능들은 coding Agent, 사내 어시스턴트, 자동화 워크벤치, 장시간 작업, 터미널 Agent, 임베드 채팅 컴포넌트에 사용할 수 있습니다.

## 모듈은 어떻게 나뉘는가

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · enterprise app   │
│ 레이아웃, 상호작용, 상태 투영                                 │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: Protocol · Client · Server              │
│ 버전 계약, envelope, 오류, 이벤트, HTTP/SSE                  │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime Composer, Skill, Tool, Question          │
│ orchestration                                                 │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: runtime semantics       │  │ Environment: Persistence     │
│ Loop · Session · Permission   │  │ · Integrations               │
│ Context · Skill · Memory      │  │ File/Memory/SQLite/Model/Host│
└──────────────────────────────┘  └─────────────────────────────┘
```

핵심 의존성 원칙은 Core가 구현 패키지를 import하지 않고, Persistence와 Integrations가 Port를 구현하며, Application이 구성을 담당하고, Client가 Core나 Server에 의존하지 않으며, Surface가 Agent loop를 복제하지 않는 것입니다. 자세한 내용은 [모듈 경계](docs/architecture/module-boundaries.md)를 참고하세요.

## 문서 바로가기

필요한 가이드나 레퍼런스로 바로 이동하세요. 단계별 학습은 [Nexum 문서 센터](docs/README.ko-KR.md)에서 시작할 수 있습니다.

| 분류 | 바로가기 링크 |
| --- | --- |
| **시작하기** | [빠른 시작 가이드(영문)](QUICKSTART.md) · [구성 예시 모음](docs/examples/README.zh-CN.md) · [풀스택 채팅 예시](docs/examples/full-stack-chat.zh-CN.md) |
| **모델과 도구** | [모델과 런타임](docs/capabilities/model-runtime.ko-KR.md) · [모델 어댑터와 Token 한도](docs/capabilities/model-adapters.ko-KR.md) · [로컬 JS 함수 호출](docs/capabilities/local-functions.ko-KR.md) · [외부 통합](docs/capabilities/integrations.ko-KR.md) · [Browser Runtime](docs/capabilities/browser.ko-KR.md) |
| **Agent 핵심 기능** | [Session](docs/capabilities/session.zh-CN.md) · [이벤트, SSE 및 작업 진행 상황](docs/capabilities/events.ko-KR.md) · [컨텍스트와 기록](docs/capabilities/context-and-history.zh-CN.md) · [Skills](docs/capabilities/skills.zh-CN.md) · [MCP 수명 주기](docs/capabilities/mcp.zh-CN.md) |
| **확장과 웹 액세스** | [Plugin 통합 가이드](docs/capabilities/plugin-integration.zh-CN.md) · [Plugin 기능 레퍼런스(영문)](docs/capabilities/plugins.md) · [선택형 웹 검색(영문)](QUICKSTART.md#optional-web-access) |
| **UI와 인터랙션** | [UI 인터랙션 프로토콜](docs/ui/interaction-protocol.zh-CN.md) · [Permission](docs/ui/permission.zh-CN.md) · [Question](docs/ui/question.zh-CN.md) · [UI 상태와 안정성](docs/ui/states.zh-CN.md) · [스타일과 테마](docs/ui/theming.zh-CN.md) |
| **패키지와 API 레퍼런스** | [모듈 API 색인](docs/modules/README.zh-CN.md) · [Core](docs/modules/nexum-core.zh-CN.md) · [Application](docs/modules/nexum-application.zh-CN.md) · [Chat Surface](docs/modules/nexum-chat-surface.zh-CN.md) · [Runtime API 안내](apis/README.ko-KR.md)（[전체 명세](apis/nexum.md)） |
| **아키텍처** | [모듈 경계](docs/architecture/module-boundaries.zh-CN.md) · [런타임 흐름](docs/architecture/runtime-flow.zh-CN.md) |

기능 문서는 중국어(간체) 또는 영어 미러를 제공합니다. 각 페이지 상단의 언어 링크로 전환할 수 있습니다.

### 이벤트 구독, 재연결 및 작업 진행 패널

이벤트 관련 내용은 하나의 문서 [이벤트, SSE 및 작업 진행 상황](docs/capabilities/events.ko-KR.md)에 통합되어 있습니다:

- **구독 및 재연결**: [빠른 구독과 커서](docs/capabilities/events.ko-KR.md#2-quick-subscription)(Client `session.events()` 및 `curl -N`)와 `state.lastSequence`, `Last-Event-ID`, `onGap`, `410` 복구 규칙.
- **진행 이벤트와 필드**: 전체 카탈로그(4절)와 주요 필드(5절). `session.started`, `run.started`, `tool.started` / `tool.completed`, `session.recovery.pending` 등을 포함합니다.
- **Goal / Orchestration / task 스냅샷 조합**: `orchestration.plan.accepted` / `worker_done` / `plan.completed`는 SSE가 아니라 **Execution Journal**(HTTP 조회, 6절) 레코드입니다. 집계 진행률은 `state.orchestrations.verifiedTasks / totalTasks`, 하위 작업 상세는 `subagent.list`로 조회합니다(7절).
- **실행 가능한 전체 예시**: [작업 진행 패널 전체 예시](docs/capabilities/events.ko-KR.md#9-complete-task-progress-panel-example)를 참고하세요.

## 장시간 작업 안정성 검증(12시간 목표)

2026-12-16, Goal Mode를 켜고 요구사항 문서를 첨부한 하나의 영속 Session에서
WorkOS 기업 인계 시나리오에 대한 12시간 목표 장시간 작업 안정성 검증을 진행했습니다. **12시간 동안 588,425개 요청을 처리하면서 서비스 측 5xx는 0건, RPS는 최대 377을 기록했습니다. PostgreSQL 일시 중지, 연결 kill, 강제 종료의 3가지 장애 주입은 모두 수 초 내 자가 복구되었고 health는 항상 정상을 유지했습니다.**

> **한눈에 보기**: 단일 영속 Session이 40–50 동시 클라이언트의 장시간 작업 혼합 부하를 12시간 동안 유지하고, 27라운드(라운드당 프로젝트 5개 × 작업 20개)를 검증 전체 통과로 완료했으며, 3회의 장애 주입도 사용자에게 보이는 영향 없이 견뎌냈습니다.

| 차원 | 지표 | 측정값 | 설명 |
| --- | --- | ---: | --- |
| 서비스 오류 | 5xx 응답 | **0** | 12시간 588,425개 요청 동안 서비스 오류 0건 |
| 요청량 | 관찰 요청 | **588,425개** | 샘플러 누적 |
| 처리량 | RPS | **최대 377** | 40–50 동시 클라이언트 혼합 부하에서 측정 |
| 동시성 | 동시 클라이언트 | **40–50** | 장시간 작업 혼합 부하 |
| 장애 복구 | PostgreSQL 일시 중지 | **8.1–12.1초** | 서비스 health 복구 |
| 장애 복구 | 연결 kill | **약 3초** | 연결 풀 대기 수 0 복귀 |
| 장애 복구 | 강제 종료 / graceful restart | **4.2–4.3초** | health 정상 유지 |
| Session 연속성 | 영속 Session | **1개** | Runtime 재연결과 컨텍스트 압축 후 목표·사실·메트릭 복구 |
| 장시간 사이클 | 완료 사이클 | **11개** | 사이클당 8개 작업, 상태 흐름 8/8 |
| 배치 실행 | 자동 라운드 | **r1–r27 완료, r28 시작** | 라운드당 프로젝트 5개 × 작업 20개; 상태 검증 100/100, 댓글 100, 태그 40, 마일스톤 10, 승인 100, 불변식 위반 0 |
| 실행 상태 | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | 실행 관측 스냅샷 |
| 카운트 오류 | 총계 / 유형 | **5,230개 / 모두 4xx** | 서비스 측 5xx 0 |
| 인프라 | PostgreSQL | 16, Docker, 포트 35432 | `shared_buffers=128MB` |
| 실행 스택 | API / worker / 호스트 | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / 10코어 macOS | Tomcat 200 스레드, HikariCP 20개 연결 |
| 리소스 사용량 | DB / 내보내기 / 여유 디스크 | 1.1 GB / 17 GB / 135 GB | 실행 관측 스냅샷 |
| 검증 결과 | 자동 테스트 | 44/44 통과 | 완료 작업 restore 수정 포함 |
| 후속 항목 | 알림 수 | 기대 +2, 실제 +1 | 이벤트 의미 후속 확인 |

## 프로젝트 상태

Nexum은 현재 조합 가능한 Core, Persistence, Integrations, Application, Protocol, Server, Client, Surface 계층을 포함합니다. File 및 SQLite Persistence, HTTP/SSE, CLI, 권한, Question, Skills, MCP, 실행 복구에는 구현 또는 검증 진입점이 있습니다. 프로젝트는 교체 가능한 Port와 버전이 있는 프로토콜을 통해 계속 발전합니다.

## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.

## Function Calling 모듈

단일 공개 패키지에서 `nexum-ai/function-calling` 및 `/csv`, `/attachment`, `/workspace`, `/git`, `/browser`, `/web`, `/shell`, `/orchestration` Group subpath로 프로토콜 우선 Tool을 가져올 수 있습니다. 빌드에는 포함되지만 Agent에 자동 주입되지 않으며, 대상 Session에 Tool 또는 Tool Group을 명시적으로 등록해야 합니다. CSV는 임의 SQL 없이 제한된 구조의 `inspect`, `sample`, `query`, `aggregate`를 제공하고 write/execute Group은 명시적 capability를 요구합니다.
## License

MIT
