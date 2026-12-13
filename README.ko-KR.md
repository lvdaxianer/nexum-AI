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

![Nexum 워크벤치: 스트리밍 응답과 도구 호출](docs/assets/readme/en-streaming.png)

## 주요 기능

![Nexum의 서브에이전트: 부모 Agent가 코드 리뷰와 스모크 테스트를 두 자식 Session에 병렬 위임](docs/assets/readme/subagent-demo.gif)

한 번의 녹화로 전체 흐름을 볼 수 있습니다. 메인 Agent가 추론하고, 독립적인 두 자식 Session에 작업을 위임하며, 실시간 상태를 추적한 뒤 최종 결과를 수집합니다. 모두 임베드 가능한 ChatSurface로 렌더링됩니다. [MP4 버전](docs/assets/readme/subagent-demo.mp4).

- **조합을 중심으로 설계** — Core, Persistence, Integrations, Application, Protocol/Surface의 다섯 계층이 교체 가능한 Port 뒤에 있습니다. 런타임 의미론을 건드리지 않고 모델, 스토리지, 전송 또는 UI를 교체할 수 있습니다. [모듈 경계](#모듈은-어떻게-나뉘는가)를 참고하세요.
- **병렬 서브에이전트** — 메인 Agent는 `subagent`, `subagent_fork`, `subagent_collect`로 독립적인 작업을 자식 Session에 위임합니다. ChatSurface는 자식 상태, 읽기 전용 transcript, 수집된 결과를 실시간으로 보여 줍니다. [서브에이전트 사용](QUICKSTART.md#use-subagents)을 참고하세요.
- **재시작 후에도 유지되는 Session** — durable inbox와 순서가 있는 이벤트 로그, SSE cursor를 이용해 충돌·연결 끊김·배포 후에도 `lastSequence`에서 재개합니다.
- **Core가 강제하는 권한** — 위험한 도구 호출은 프롬프트에 의존하지 않고 구조화된 승인 프로토콜로 일시 중지하고 재개할 수 있습니다.
- **필요할 때 로드되는 Tools와 Skills** — Session 단위 도구 카탈로그를 사용하며 MCP, HTTP, 로컬 JavaScript 함수가 하나의 `NexumToolBinding` 계약을 공유합니다.
- **모델 선택의 자유** — HTTP로 런타임 모델 레지스트리를 갱신하고, 이미지와 문서를 2단계 멀티모달 파싱으로 처리합니다.
- **하나의 패키지, 모든 Surface** — `npm install nexum-ai` 후 애플리케이션에 `ChatSurface`를 임베드하거나 같은 Runtime으로 CLI, TUI, HTTP/SSE를 제공할 수 있습니다.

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

- Skill은 frontmatter에 필요한 도구를 선언하고 Host Provider는 Session이 도구 카탈로그를 해석할 때까지 지연 로드됩니다.
- 모델에는 현재 Session에 필요한 도구만 표시되며 Skill 변경은 다음 모델 요청에 적용됩니다.
- MCP, HTTP, 로컬 JavaScript 함수는 권한·타임아웃·취소 경계를 포함한 동일한 `NexumToolBinding` 계약을 공유합니다.

![검증된 Skill 레지스트리](docs/assets/readme/en-skills.png)

### 모델 선택의 자유

- 런타임 모델 레지스트리를 HTTP로 갱신하고 기능을 탐색하며, 설정 가능한 retry와 backoff를 갖춘 안정적인 오류 코드를 사용합니다.
- 2단계 멀티모달 파이프라인에서 vision model이 이미지를 먼저 파싱하고 task model이 이를 전달받습니다. DOCX, PDF, CSV, XLSX는 로컬에서 파싱합니다.
- 전역 role prompt와 Session별 prompt를 분리해 조합합니다.

![멀티모달 parser가 포함된 런타임 모델 설정](docs/assets/readme/en-model.png)

### 하나의 패키지, 모든 Surface

- `npm install nexum-ai` 한 번으로 설치하고 타입이 있는 ESM subpath에서 필요한 것만 import합니다.
- 임베드 가능한 `ChatSurface`는 컨테이너에 반응하는 레이아웃, 라이트/다크 테마, CSS variable 재정의를 지원하며 고정 페이지 레이아웃을 요구하지 않습니다. Session별 Goal mode는 ask-only 권한을 자동 승인할 수 있지만 명시적 deny와 Host/Sandbox 안전 검사는 유지합니다.
- CLI, TUI, HTTP/SSE Server를 같은 Runtime에서 제공합니다.

## Nexum과 Pi, OpenCode, Claude Code 비교

Pi, OpenCode, Claude Code는 바로 설치해 사용하는 terminal-first coding Agent입니다. Nexum은 자체 Agent 제품을 만드는 팀을 위한 **임베드 가능하고 프로토콜 우선인 Agent Runtime**이며, 같은 Runtime에서 CLI, TUI, ChatSurface도 제공합니다.

| 항목 | Nexum | Pi | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 핵심 목적 | UI 비종속 Runtime과 임베드 UI | 작고 확장 가능한 Agent harness | 완성도 높은 오픈소스 coding Agent | 다듬어진 상용 coding Agent |
| 모델 | OpenAI 호환 endpoint, HTTP 갱신 | 다수 Provider | Models.dev의 다수 Provider | Anthropic Claude |
| Surface | HTTP/SSE, `ChatSurface`, CLI/TUI | TUI, RPC, Node SDK | TUI, Web/Desktop, IDE/ACP | CLI, IDE, headless, SDK |
| Tools/MCP/Skills | Session별 지연 로드, MCP + OAuth | 소수의 기본 도구와 확장 | 전체 도구 세트, MCP, Skills | 도구, MCP, Skills, Hooks, Plugins |
| 복구와 권한 | Core 승인, durable inbox, 이벤트 로그 | 확장 기능에 의존 | 권한 규칙과 Session snapshot | 세밀한 권한, Hooks, Worktree, rewind |
| 적합한 용도 | 자체 Web, Desktop, 사내 Agent 제품 | 최소 터미널 harness | 일상적인 터미널·IDE·Desktop coding | Claude 중심의 기업 팀 |

## 왜 Nexum이라는 이름인가

`Nexum`은 “연결” 또는 “결합”을 뜻합니다. Agent 의미론, 환경 능력, 프로토콜, 상호작용 Surface를 연결하는 Runtime입니다. 특정 UI나 Agent 유형이 아니라 이 구성 요소들을 조합하고 재사용하는 것이 목적이므로 이름은 단순히 Nexum입니다.

## 빠른 시작

`npm install nexum-ai`로 패키지를 설치한 뒤 Runtime을 조합하거나 Web 애플리케이션에 `ChatSurface`를 임베드하세요. 설치, 모델 설정, 권한, prompt, 서브에이전트와 구성 예시는 **[Quick Start Guide](QUICKSTART.md)**를 참고하세요.

## Nexum이 해결하는 문제

Agent 애플리케이션에는 서로 다른 속도로 변하는 여러 관심사가 있습니다.

- coding loop, Session, context compaction, 권한, Skills 같은 런타임 의미론
- 모델, 파일, Shell, 데이터베이스, 이벤트, MCP 같은 환경 능력
- HTTP, SSE, 프로세스 내 호출 같은 전송 경계
- Web, Desktop, TUI, CLI 또는 업무 시스템 같은 표현 Surface

Nexum은 이 요소들을 독립적으로 이해하고 교체할 수 있도록 합니다. Core는 의미론을 소유하고, Persistence와 Integrations는 환경 능력을 제공하며, Application은 Runtime을 조합하고, Protocol/Client/Server는 외부 경계를 노출하며, Surface는 상태를 렌더링합니다.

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

## 문서

[Nexum 문서 센터](docs/README.md)에서 시작하세요.

- [Composition examples](docs/examples/README.md)
- [Capabilities](docs/capabilities/session.md)
- [Module API index](docs/modules/README.md)
- [Runtime API reference](apis/nexum.md)
- [UI interaction protocols](docs/ui/interaction-protocol.md)
- [Architecture](docs/architecture/module-boundaries.md)

모든 공개 사용 페이지에는 중국어 미러가 있습니다. 페이지 상단의 언어 링크로 전환할 수 있습니다.

## 프로젝트 상태

Nexum은 현재 조합 가능한 Core, Persistence, Integrations, Application, Protocol, Server, Client, Surface 계층을 포함합니다. File 및 SQLite Persistence, HTTP/SSE, CLI, 권한, Question, Skills, MCP, 실행 복구에는 구현 또는 검증 진입점이 있습니다. 프로젝트는 교체 가능한 Port와 버전이 있는 프로토콜을 통해 계속 발전합니다.

## License

MIT
