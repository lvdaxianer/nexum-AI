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
} from "@nexum/integrations/model-adapters"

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
## License
MIT
