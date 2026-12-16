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
## License
MIT
