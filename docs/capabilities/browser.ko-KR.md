# Browser Runtime

[English](browser.md) · [简体中文](browser.zh-CN.md) · [繁體中文](browser.zh-TW.md) · [Español](browser.es.md) · [日本語](browser.ja-JP.md) · 한국어 · [Português (Brasil)](browser.pt-BR.md)

Browser는 Core의 Browser Contract, Application의 Runtime/Tool Catalog, Integrations의 Adapter로 구성된 Nexum의 선택적 모듈입니다. `browser` 설정이 없으면 Runtime은 Browser Session, Browser Tool 또는 추가 MCP 연결을 만들지 않습니다. MCP 기반 Browser Adapter와 Passthrough는 Application이 주입한 하나의 MCP Registry를 공유합니다.

## Normalized 모드

`normalized`는 선택된 Provider를 표준 Browser Tool(`browser_snapshot`, `browser_inspect_batch`, `browser_navigate`, `browser_click`, `browser_fill`, `browser_press`, `browser_scroll`, `browser_wait`, `browser_screenshot`, `browser_console_messages`, `browser_network_requests`, `browser_request`, `browser_login`)에 매핑합니다. Adapter의 capability descriptor가 노출할 도구를 결정하며, 선언되지 않은 기능은 `browser_unsupported_capability`를 반환합니다.

### 독립 URL 배치 점검

`browser_inspect_batch`는 URL별로 `navigate -> observe`를 순서대로 실행합니다. 명시적으로 선택한 Adapter가 `browser.navigate`와 `browser.observe`를 모두 선언할 때만 모델 Tool catalog에 포함됩니다.

Core 스케줄러(`nexum-ai/core`의 `createNexumBrowserBatchScheduler`, `NEXUM_BROWSER_BATCH_DEFAULTS`)의 기본 한도는 배치당 최대 2개 항목, 6초 시간 예산, admission cost 8, 실패 항목당 추가 재시도 최대 1회입니다. URL 하나의 admission cost는 2이며 재시도는 현재 항목만 다시 실행하고 admission cost를 추가하지 않습니다. 한 번의 도구 호출로 최대 32개 URL을 배치에 나눠 처리할 수 있고 각 URL은 최대 2,048자입니다.

각 항목은 소요 시간, 시도 횟수, 관찰 결과와 함께 `completed`, `failed`, `pending`을 반환합니다. 한 항목이 실패해도 다른 결과를 버리지 않으며 전체 상태는 `completed`, `partial`, `failed` 중 하나입니다. 외부 취소 시 시작하지 않은 항목만 `pending`으로 남고 URL의 사용자 이름, 비밀번호, 민감 쿼리 파라미터, Fragment는 가려집니다.

배치 점검은 click, fill, press, login 또는 임의 요청을 합치지 않습니다. 동적 페이지 상태에 의존하는 작업은 최신 `observationID`와 `revision`을 가진 단일 단계 도구로 유지됩니다.

## Normalized Adapter

| Adapter ID | Provider | Backend | 설명 |
| --- | --- | --- | --- |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | 연결된 MCP Server를 재사용하며 기본 동작과 스크린샷은 `tools/list`를 따름 |
| `browserbase` | Browserbase | `headless-remote` | 호스트 CDP Transport를 재사용하며 로컬 fallback 없음 |

`chrome-devtools`, `browser-use-mcp`, `browserbase`는 `normalized` 모드만 지원합니다. Adapter는 호스트가 등록하고 `adapterSelection`으로 명시적으로 선택하며 Provider 자동 전환이나 로컬 브라우저로의 암묵적 fallback은 없습니다.

Playwright MCP 예시에서 MCP Transport와 자격 증명은 호스트가 관리하고 Adapter는 이미 연결된 `serverID`만 참조합니다:

```ts
import { createNexumBrowserAdapterRegistry, createNexumBrowserArtifactStore } from "nexum-ai/core"
import { createEmbeddedRuntime } from "nexum-ai/application"
import { createPlaywrightMcpBrowserAdapter } from "nexum-ai/integrations"
import type { McpPort } from "nexum-ai/core"

declare const mcp: McpPort
const artifactStore = createNexumBrowserArtifactStore()
const adapter = createPlaywrightMcpBrowserAdapter({ mcp, serverID: "playwright", artifactStore })
const adapters = createNexumBrowserAdapterRegistry({ adapters: [adapter] })

const runtime = createEmbeddedRuntime({
  browser: {
    adapterRegistry: adapters,
    adapterSelection: { adapterID: "playwright-mcp", mode: "normalized" },
    adapterRegistryOwnership: "owned",
    artifactStore,
  },
})
```

`adapterRegistryOwnership`의 기본값은 `borrowed`입니다. Registry가 해당 Runtime 전용일 때만 `owned`로 설정하면 `runtime.close()`가 Browser Session과 Backend를 닫은 뒤 Registry를 닫습니다. 공유 Registry가 일찍 닫히지 않습니다.

각 Browser Session은 workspace와 선택적 owner Session에 묶입니다. owner Nexum Session을 삭제하면 MCP Session scope를 제거하기 전에 Browser Page/Session을 정리하고, Runtime 종료 시에도 같은 경계로 남은 리소스를 해제합니다. Browser Event는 `browser.events`를 통해 EventSink로 들어가고 스크린샷 같은 큰 콘텐츠는 `NexumBrowserArtifactStore` 참조로 반환됩니다.

### 제한된 진단·요청·로그인

- `browser_console_messages`와 `browser_network_requests`는 최대 500개, 텍스트 최대 8 KiB의 요약을 반환하고 Network URL에서 사용자 이름, 비밀번호, 민감 쿼리를 제거합니다.
- `browser_request`는 HTTP(S) `GET`, `POST`, `PUT`, `PATCH`, `DELETE`만 허용하고 body는 최대 64 KiB, 타임아웃은 최대 30초입니다. 원본 또는 민감 Header는 거부하고 응답 Header는 가리며 초과 응답은 안정적인 오류를 반환합니다.
- `browser_login`은 `credentialRef`, 선택적 `loginURL`, 타임아웃만 받고 비밀번호, Cookie, Storage, Token은 받지 않습니다. 실제 비밀값은 호스트 자격 증명 경계 안에서 해석됩니다.
- 모두 Session/Workspace ownership과 Browser Permission을 거치며 선언된 기능만 노출됩니다. Adapter 설정에는 `credentialRef`(예: `browserbase/api-key`)만 저장되고 browser-use MCP의 `browser_login`도 이 `credentialRef`와 일치해야 합니다.

## Passthrough 모드

표준 Adapter가 없는 MCP Server나 공급업체 고유 도구가 필요하면 지정한 Server만 통과시킵니다:

```ts
const runtime = createEmbeddedRuntime({
  browser: {
    passthrough: {
      serverID: "browser-use",
      scope: { kind: "global" },
    },
  },
})
```

Passthrough는 원본 MCP Tool을 Browser Contract처럼 위장하지 않고 MCP Registry와 Session Tool Runtime을 재사용합니다. `serverID`, `scope`, 현재 Session 가시성과 일치하는 도구만 카탈로그에 들어오며 설정이 없으면 일반 MCP 동작이 유지됩니다. 권한 식별자는 `mcp://<server>/<tool>`에 대한 `mcp.call`이고 Session binding 격리를 유지합니다. MCP 등록, OAuth, Credential Store, 도구 갱신 수명 주기는 바꾸지 않습니다.

## 보안 및 기능 경계

- Adapter는 호스트가 선택하며 모델이 Provider를 전환하거나 fallback을 사용할 수 없습니다.
- 자격 증명, Cookie, Storage, Authorization header, MCP Transport는 Browser Adapter 설정에 들어가지 않습니다.
- 작업은 snapshot의 `observationID`와 `revision`을 가지며 만료된 참조는 `browser_observation_stale`을 반환합니다.
- 공급업체 전용 또는 매핑되지 않은 MCP Tool은 Core Browser Contract를 넓히지 않고 Passthrough로 유지됩니다.
