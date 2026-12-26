# `nexum-ai/function-calling`

[English](nexum-function-calling.md) · [简体中文](nexum-function-calling.zh-CN.md) · [繁體中文](nexum-function-calling.zh-TW.md) · [Español](nexum-function-calling.es.md) · [日本語](nexum-function-calling.ja-JP.md) · 한국어 · [Português (Brasil)](nexum-function-calling.pt-BR.md)

`npm install nexum-ai`로 설치합니다. `@nexum/function-calling`은 저장소 내부 workspace 패키지 이름이며 별도의 공개 npm 패키지가 아닙니다.

## 책임과 경계

프로토콜 직렬화 가능한 Tool 정의, 명시적 Registry, 추상 capability Port, 사전 빌드 Tool Group을 제공합니다. 런타임 의존성은 `@nexum/core`와 `@nexum/protocol`뿐이며 구현은 추상 Port만 사용합니다. subpath를 import하거나 Resolver를 생성하는 것만으로 카탈로그가 바뀌지 않습니다. Git·Web·구형 Workspace Group/subpath는 더 이상 배포되지 않습니다(`nexum-ai/web` Runtime은 별도 유지).

## 공개 subpath 목록

- `nexum-ai/function-calling`
- `nexum-ai/function-calling/registry`
- `nexum-ai/function-calling/ports`
- `nexum-ai/function-calling/resolver`
- `nexum-ai/function-calling/attachment`
- `nexum-ai/function-calling/csv`
- `nexum-ai/function-calling/json`
- `nexum-ai/function-calling/document`
- `nexum-ai/function-calling/spreadsheet`
- `nexum-ai/function-calling/filesystem`
- `nexum-ai/function-calling/browser`
- `nexum-ai/function-calling/shell`
- `nexum-ai/function-calling/orchestration`

## 사전 빌드 Group과 기본 파일 도구

Group ID: `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem`(읽기 전용 `filesystem_read`, `filesystem_list`, `filesystem_search`), `browser.readonly`, `shell`, `orchestration`. Application은 별도로 기본 `read`, `write`, `delete`, `list`, `search`를 제공합니다(`edit`는 호환 실행 별칭으로만 유지).

## Tool Resolver Chain을 이용한 온디맨드 로딩

`attachment`, `csv`, `json`, `document`, `spreadsheet` subpath의 Factory는 `NexumToolResolver`를 반환합니다:
- **명시적 등록**: `NexumRuntimeOptions.toolResolvers` 또는 `runtime.registerToolResolver(...)`에 전달합니다.
- **요청마다 Session 단위 격리 해석**: 컨텍스트에는 Session ID와 첨부 메타데이터(점으로 시작하는 `extension` 예 `.csv`, `mime`, `sizeBytes`, `status`, 스칼라 `metadata`)가 포함되며 사전 빌드 Factory는 `status === "ready"`만 매칭합니다.
- **실행 가능한 도구만 노출**: `dataSource`가 설정되지 않은 Factory는 빈 목록을 반환합니다. Core는 유효하지 않은 binding을 제외하고 `invalid_contribution`을 보고합니다. `nexum-ai`에는 `SpreadsheetDataSourcePort` 기본 구현이 없으므로 spreadsheet 도구는 호스트가 데이터 소스를 제공해야 합니다.
- **커스텀 Resolver**: `nexum-ai/core`(또는 `nexum-ai/core/tools`)의 추상이나 `nexum-ai/function-calling/resolver`의 `createNexumFunctionCallingToolResolver`를 사용합니다.

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"
import { createNexumToolResolverChain } from "nexum-ai/core/tools"
import type { CsvDataSourcePort, DocumentDataSourcePort, SpreadsheetDataSourcePort } from "nexum-ai/function-calling/ports"

declare const csvPort: CsvDataSourcePort
declare const docPort: DocumentDataSourcePort
declare const sheetPort: SpreadsheetDataSourcePort

const resolvers = [
  createCsvToolResolver({ dataSource: csvPort }),
  createPdfToolResolver({ dataSource: docPort }),
  createSpreadsheetToolResolver({ dataSource: sheetPort }),
]
const chain = createNexumToolResolverChain(resolvers)
// On an Application Runtime: pass `toolResolvers: resolvers` to options,
// or call `runtime.registerToolResolver(resolvers[0])`.
```


## 조합, 가시성 필터와 이름 충돌 우선순위

`setToolGroupVisibilityResolver(...)`는 `registerToolGroup`으로 미리 등록한 Group에만 적용되고 Resolver Chain 도구에는 적용되지 않습니다. Skill Session Tool은 전역 Tool보다 우선하며, 호스트 전역 내장 도구(`attachment_search`, `attachment_read` 등)는 같은 이름의 Function Calling Group/Resolver 도구보다 우선하므로 스키마가 첨부 상태에 따라 바뀌지 않습니다.

## 검증(저장소 개발)

`bun test --cwd packages/nexum-function-calling` · `bun run --cwd packages/nexum-function-calling typecheck`
전체 설명은 [패키지 README](../../packages/nexum-function-calling/README.ko-KR.md)를 참조하세요.
