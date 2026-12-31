# Nexum integrations — 환경 능력 어댑터
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
이 README는 Nexum의 환경 능력 어댑터을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

내장 모델 카탈로그에는 OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM,
MiniMax, Mistral, Gemini를 위한 공식 어댑터 9개와 프리셋 50개가 포함됩니다.
모든 프리셋은 Core의 프로토콜 중립 계약을 재사용하며 인증 정보는 사용자가 제공합니다.
커스텀 어댑터도 동일한 subpath를 통해 등록할 수 있습니다.
## 모델 용량 매개변수

모델 preset은 `contextWindow`(전체 컨텍스트 용량)와 선택적
`maxOutputTokens`(검증된 최대 출력 용량)를 제공합니다. 이는 모델 메타데이터이며
Messages 프로토콜의 `maxTokens`와 다릅니다. `maxTokens`의 기본값은 `8,192`이고
상위 요청의 `max_tokens`로 직렬화됩니다. 자세한 내용은 [모델 어댑터 용량 참고](../../docs/capabilities/model-adapters.ko-KR.md)를 확인하세요.

## 설치

```bash
npm install nexum-ai
```
## 기능 설명

이 README는 Nexum의 환경 능력 어댑터을 설명합니다. 명확한 공개 경계를 유지하며 다른 Nexum Runtime 계층과 조합할 수 있습니다.

코드 예제와 프로토콜/API 이름은 그대로 유지하여 바로 복사해 사용할 수 있습니다.
## 예제

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```
## 전체 레퍼런스

전체 섹션, 매개변수 및 경계 설명은 [README.md](README.md).


관련 링크

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## 파일 첨부

지원 확장자: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, .tgz.


Nexum은 텍스트, 설정, 소스 코드, Markdown, CSV, DOC/DOCX, PDF와 ZIP, TAR, TAR.GZ, TGZ 아카이브를 지원합니다. ChatSurface는 64 KiB 이하이고 예상 콘텐츠가 8,000 Token 이하인 파일만 인라인으로 유지하며, 이미지는 크기가 제한된 인라인 멀티모달 첨부로 처리합니다.

큰 파일은 Runtime이 관리하는 Session 범위 첨부 workspace로 업로드되며 프로젝트 workspace와 분리됩니다. 약 8 MiB 재개 가능한 바이너리 chunk, 멱등 키, 체크섬 검증, 상태 폴링을 사용하고 Prompt에는 첨부 참조만 전달합니다.

모델은 필요할 때만 제한된 어휘 검색과 파일/행 범위 읽기로 리소스를 가져옵니다. 결과에는 출처 메타데이터와 호출별 상한이 있으며 전체 파일을 자동으로 context에 넣지 않습니다. OCR, RAR, 7z, 암호화 아카이브와 재귀적인 중첩 추출은 지원하지 않습니다.
## License
MIT

## 1.4.0 새 기능 및 변경

- `nexum-ai/integrations`는 `createPlaywrightMcpBrowserAdapter`, `createChromeDevToolsBrowserAdapter`, `createBrowserUseMcpBrowserAdapter`, `createBrowserbaseBrowserAdapter`를 내보내며 ID는 `playwright-mcp`, `chrome-devtools`, `browser-use-mcp`, `browserbase`입니다.
- Adapter는 호스트만 선택하며 Provider 자동 전환이나 로컬 브라우저 fallback이 없습니다. MCP 기반 Adapter는 기존 `McpPort`/MCP Registry를 재사용합니다.
- 모델 Adapter(`chat-completions`, `messages`, `responses`)는 네트워크·인증·타임아웃·속도 제한·업스트림 오류를 안정적인 코드로 분류하고 진단을 마스킹합니다.

[Browser Runtime](../../docs/capabilities/browser.ko-KR.md)
