# Nexum application — Runtime 구성
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
이 README는 Nexum의 Runtime 구성을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.
## 설치

```bash
npm install nexum-ai
```
## 기능 설명

이 README는 Nexum의 Runtime 구성을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

코드 예제와 프로토콜/API 이름은 그대로 유지하여 바로 복사해 사용할 수 있습니다.
## 예제

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import type { ModelPort } from "nexum-ai/core"

declare const model: ModelPort
const runtime = createEmbeddedRuntime({ model, defaultAgentMode: "plan" })
const session = await runtime.sessionService.create({
  directory: process.cwd(),
  name: "demo",
  mode: "build",
})
await runtime.codingLoop.run({ sessionID: session.sessionID, text: "检查当前项目" })
```
## 전체 레퍼런스

전체 섹션, 매개변수 및 경계 설명은 [README.md](README.md).


## Plugin 모델 스트림

Plugin 모델 서비스는 프로토콜 중립적인 `reasoning`, `text`, `completed` 증분을 반환하는 비동기 `NexumPluginModelPort.stream`을 제공합니다. 전체 관찰성이 필요한 Plugin은 `stream`을 사용하고, `complete`는 기존 통합을 위한 편의 수집기로 사용할 수 있습니다. 호스트는 Provider의 실제 reasoning 증분을 전달하고 메인 Agent와 공유하는 Session 이벤트 스트림에 `plugin.model.*` 이벤트를 게시합니다. Plugin은 Provider reasoning을 자체 요약으로 바꾸면 안 됩니다.

Provider가 reasoning 증분을 반환하지 않으면 호스트는 `plugin.model.reasoning.unavailable`을 게시하며 사고 과정을 만들지 않습니다. UI는 `plugin.model.*` 타입과 `data.pluginID`로 구분하여 Plugin 추론을 메인 Agent와 같은 화면에 표시할 수 있습니다.

관련 링크

- [README.md](../../README.md)
- [README.md](../../docs/README.ko-KR.md)
- [nexum.md](../../apis/nexum.ko-KR.md)
- [nexum-application.md](../../docs/modules/nexum-application.ko-KR.md)
- [session-tool-runtime.md](../../docs/examples/session-tool-runtime.ko-KR.md)
- [plugin-integration.md](../../docs/capabilities/plugin-integration.ko-KR.md)
- [plugins.md](../../docs/capabilities/plugins.ko-KR.md)
## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.
## 도구와 온디맨드 로딩

- **기본 작업 공간 도구**: Application은 Session 작업 디렉터리 범위 내에서 `read`, `write`, `delete`, `list`, `search`를 기본 등록하며 Host Port와 Permission Policy를 거칩니다(`read`/`list`/`search`는 `read` 권한, `write`/`delete`는 `write` 권한). 이전 `edit`는 호환 실행 별칭으로만 남습니다.
- **첨부 메타데이터 기반 지연 도구**: `NexumRuntimeOptions.toolResolvers` 또는 `runtime.registerToolResolver(...)`에 `nexum-ai/function-calling/...`의 Factory를 전달합니다. Runtime은 매 모델 요청 전 첨부 메타데이터(`ready` 상태, 점이 붙은 확장자, MIME, 크기)를 바탕으로 Session별 격리된 카탈로그를 해석합니다.
- **실행기와 이름 우선순위**: `dataSource`가 없는 Factory는 도구를 제공하지 않습니다. 호스트 전역 내장 도구 이름(`attachment_search`/`attachment_read` 등)은 같은 이름의 Function Calling Group/Resolver 도구보다 우선하므로 스키마가 바뀌지 않습니다. 자세한 내용은 [Function Calling 가이드](../../packages/nexum-function-calling/README.ko-KR.md)를 참조하세요.

## License
MIT

## 1.4.0 새 기능 및 변경

- `NexumRuntimeOptions.browser`는 선택 설정입니다. `adapterRegistry`+`adapterSelection`으로 normalized Adapter를 고르고 `passthrough`는 `serverID`/`scope`로 MCP 도구를 필터링하며 둘은 같은 MCP Registry를 공유합니다. `browser_inspect_batch`는 `browser.navigate`와 `browser.observe`가 모두 있을 때만 노출됩니다.
- 오케스트레이션 진행은 `NexumOrchestrationState`로 투영되어 지문 기준 중복 제거 후 `orchestration.task.updated`(`{ planID, task, progress }`)로 발행됩니다.

[Browser Runtime](../../docs/capabilities/browser.ko-KR.md)
