# Nexum 프롬프트 구조와 관계 매트릭스

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

이 문서는 Nexum의 프롬프트, 컨텍스트, Tool Definition의 관계를 설명하는 독립 문서입니다. 각 계층의 책임, 범위, 주입 시점, 영속화 여부, 덮어쓰기 규칙과 모델 주도 subAgent 위임 흐름을 정의합니다.

## 핵심 원칙

Nexum은 모든 지시를 하나의 거대한 프롬프트로 합치지 않습니다. 모델 호출 전에 Runtime이 다음 소스를 조합합니다.

```text
제품 컨텍스트
  + 내장 기본 role 정책
  + 사용자 정의 전역 role 정책
  + Session prompt
  + 언어 정책
  + Agent mode 정책
  + 활성화된 Skill 지시
  + 프로젝트 컨텍스트
  + canonical history와 현재 입력
  + Tool Definitions
  = 하나의 모델 요청
```

- 내장 기본 role은 Runtime의 기준이며 사용자 정의 role로 삭제되지 않습니다.
- 사용자 정의 전역 role은 추가됩니다. 제품 역할, 말투, 언어, 팀 규칙에 사용합니다.
- Session prompt는 하나의 Session에만 적용되는 작업 범위와 출력 형식입니다.
- 모델이 작업 복잡도를 이해하고 위임을 결정하며, Runtime은 정책과 `subagent` / `subagent_fork`의 가용성, 실행, 권한, 복구를 보장합니다.
- Tool Definition은 system prompt는 아니지만 모델이 실행할 수 있는 행동을 결정합니다.

## 프롬프트 관계 매트릭스

| 계층 | 소스 | 책임 | 범위 | 주입 시점 | 영속화 | 덮어쓰기 규칙 | source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 제품 컨텍스트 | `packages/nexum-core/src/prompts/product-context.txt` | 제품 경계와 Runtime 의미 | 모든 Runtime / Session | 모든 요청 | 없음 | 기본 계층 | `runtime:product-context` |
| 내장 기본 role | `packages/nexum-core/src/prompts/default-role.txt` | 역할, 분해, 복잡도 판단, subAgent 협업, 검증 | 모든 Runtime / Session | 모든 요청 | 없음 | 사용자 정의 role로 삭제 불가 | `runtime:default-role` |
| 사용자 정의 전역 role | `rolePrompt.update({ prompt })` | 공통 역할, 말투, 언어, 팀 규칙 | 한 Runtime의 모든 Session | 모든 요청 | Role Prompt Store | 기본 role에 추가 | `runtime:custom-role` |
| Session prompt | `sessionPrompt` / `session.update` | 현재 범위, 제약, 출력 형식 | 한 Session | Session 요청마다 | Session 메타데이터 | Runtime 계층을 대체하지 않음 | `session:prompt` |
| 언어 정책 | `language-*.txt` | 출력 및 추론 언어 | 한 Session | Session 요청마다 | locale/profile | locale로 선택 | `runtime:language-profile` |
| Agent mode | `agent-mode-plan.txt` | Plan 모드 제한과 계획 파일 | 현재 실행 | Plan 모드만 | mode는 저장, 본문은 임시 | 활성화된 경우만 | `runtime:agent-mode` |
| Skill 지시 | Skill의 `SKILL.md` | 전문 작업 흐름과 경계 | 현재 Prompt에서 활성화된 Skill | Skill 해결 후 | 등록 정보만 저장 가능 | 활성화와 권한 필요 | `skill:<skill-id>` |
| 프로젝트 컨텍스트 | Project Context Port | 저장소 사실, 규칙, 참조 | 현재 프로젝트 / Session | 필요할 때 | 기본적으로 없음 | 소스 설정에 따름 | 소스 ID |
| canonical history | Message Store | 이전 user / assistant / tool 및 영속 system 사실 | 한 Session | 모든 요청 | 있음 | 임시 prompt가 대체하지 않음 | message source |
| 현재 입력 | `prompt({ text })` | 이번 Prompt의 작업 | 한 Prompt | admission 후 | 있음 | 해당 없음 | user message |
| 동적 Runtime prompt | step 제한, 이어쓰기, 첨부, 압축 | 실행 상태 처리 | 현재 step / run | 조건 발생 시 | 압축 summary만 durable | Runtime 상태로 결정 | Runtime ID |
| Tool Definition | Local / Skill / MCP / Plugin registry | 동작, 인자, 경계 | Session / 현재 요청 | 각 step 전 | 없음 | orchestration tool은 제거 불가 | tool name |

## 논리적 주입 순서

```text
1. runtime:product-context
2. runtime:default-role
3. runtime:custom-role       (설정된 경우)
4. session:prompt             (설정된 경우)
5. runtime:language-profile
6. runtime:agent-mode         (Plan 모드만)
7. skill:<skill-id>           (활성화된 경우)
8. 프로젝트 컨텍스트
9. canonical history + 현재 입력

Tool Definitions는 messages와 별도로 전달:
read / write / edit / shell / Skill / MCP / Plugin / subagent / subagent_fork
```

## 모델 주도 subAgent 흐름

```text
복잡한 작업
  -> 기본 role 정책 주입
  -> 모델이 복잡도와 독립 경계를 이해
  -> subagent / subagent_fork 호출
  -> Tool과 권한 검증
  -> 독립 child Session 생성
  -> 자식 작업 실행 및 결과 전달
  -> 부모 모델이 비교, 검증, 통합
```

이는 고정 키워드 매칭이 아니라 모델 주도 Tool Calling입니다. Runtime은 기본 role을 항상 유지하고, 명시적 Workflow catalog가 있어도 orchestration tool을 보존하며, 자식 Session의 권한·취소·복구·결산을 관리합니다.

## 요구사항을 배치할 위치

| 요구사항 | 권장 계층 | 예 |
| --- | --- | --- |
| 모든 Agent 작업의 원칙 | 기본 role / Runtime policy | 복잡한 작업을 분해하고 검증 |
| 팀 공통 습관 | 사용자 정의 전역 role | 한국어로 응답 |
| 현재 작업 범위 | Session prompt | core만 변경 |
| 전문 절차 | Skill | 마이그레이션 리뷰 |
| 저장소 사실과 규칙 | Project context | `AGENTS.md` |
| 이번 목표 | Current Prompt | 로그인 구현 |
| 실행 가능한 능력 | Tool / Plugin / MCP | 파일, Shell, subAgent |

## 디버깅 체크리스트

subAgent가 호출되지 않으면 다음을 확인합니다.

1. `subagent` capability가 활성화되어 있는가?
2. 요청에 `runtime:default-role`이 있는가?
3. 기본 role에 복잡도 판단과 위임 규칙이 있는가?
4. Tool catalog에 `subagent` / `subagent_fork`가 있는가?
5. 선택한 모델이 Tool Calling을 지원하는가?
6. 권한, 동시성, 깊이, timeout, 부모 Session 상태로 거부되지 않았는가?

## 구현 참조

- [기본 role](../../packages/nexum-core/src/prompts/default-role.txt)
- [Coding Loop](../../packages/nexum-core/src/index.ts)
- [Local Tools](../../packages/nexum-application/src/local-tools.ts)
- [Session Tool catalog](../../packages/nexum-application/src/session-tool-runtime.ts)
