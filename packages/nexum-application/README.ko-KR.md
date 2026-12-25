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
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-application.md](../../docs/modules/nexum-application.md)
- [session-tool-runtime.md](../../docs/zh-CN/examples/session-tool-runtime.md)
- [plugin-integration.md](../../docs/zh-CN/capabilities/plugin-integration.md)
- [plugins.md](../../docs/capabilities/plugins.md)
## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.
## License
MIT
