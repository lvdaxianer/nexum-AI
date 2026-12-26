# Nexum Function Calling

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [日本語](README.ja-JP.md) · 한국어 · [Português (Brasil)](README.pt-BR.md)

Function Calling은 별도의 공개 `@nexum/*` 패키지가 아니라 단일 공개 패키지 `nexum-ai`를 통해 배포됩니다.

```bash
npm install nexum-ai
```

안정적인 subpath에서 프로토콜 우선 Registry 또는 사전 빌드 Group을 가져옵니다:

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## 첨부 파일 기반 온디맨드 도구 (Tool Resolver Chain)

Function Calling은 첨부 파일 메타데이터에 따라 필요한 도구만 제공하는 Resolver Factory를 제공합니다. Runtime 생성 시 `NexumRuntimeOptions.toolResolvers`로 전달하거나 나중에 `runtime.registerToolResolver(...)`로 등록합니다:

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"

runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

다른 Factory도 같은 subpath 규칙을 따릅니다. `createAttachmentToolResolver`는 `nexum-ai/function-calling/attachment`, `createJsonToolResolver`는 `nexum-ai/function-calling/json`에 있습니다. `createDocumentToolResolver`(`nexum-ai/function-calling/document`)는 PDF·DOC·DOCX·TXT·Markdown을, `createPdfToolResolver`는 PDF만 매칭합니다.

해석 규칙:

- **요청마다·Session마다 격리 해석**: 각 모델 요청 전에 Runtime이 등록된 Resolver를 실행하고 일치하는 binding만 해당 Session에 노출합니다. 첨부 컨텍스트에는 앞에 점이 붙은 `extension`(예: `.csv`), `mime`, `sizeBytes`, `status`와 스칼라 `metadata`(`receivedBytes`, `entryCount`, `errorCode`)가 포함되며, `permissions`와 `parser` 필드는 호스트가 `toolContext`를 전달할 때 제공됩니다. 사전 빌드 Factory는 `status === "ready"`인 첨부만 매칭합니다.
- **정의와 실행기 바인딩**: 각 contribution은 직렬화 가능한 Tool 정의와 `execute`를 함께 묶습니다. Core의 Resolver Chain은 유효하지 않은 binding(이름 또는 `execute` 누락)을 제외하고 `resolution.failures`에 `errorCode: "invalid_contribution"`으로 보고합니다.
- **데이터 소스가 없으면 도구도 없음**: 모든 사전 빌드 Factory의 `dataSource`는 선택 사항이지만 생략하면 빈 배열을 반환합니다. 실행해 봤자 「데이터 소스 미설정」 오류만 내는 도구가 모델에 노출되지 않습니다. `nexum-ai`는 `SpreadsheetDataSourcePort`의 기본 구현을 제공하지 않으므로, `spreadsheet_*` 도구를 쓰려면 호스트가 자체 워크북 저장소에 `inspect`와 `sample`을 구현해야 합니다. 내부 테스트 워크벤치는 attachment·CSV·JSON·document 네 가지 Resolver를 등록하고, XLSX는 Server가 파싱한 내용을 내장 첨부 도구로 읽습니다.
- **명시적 등록·부작용 없음**: subpath를 import하거나 Resolver를 생성하는 것만으로는 어떤 Runtime이나 Session 카탈로그도 바뀌지 않습니다. 커스텀 Resolver는 `nexum-ai/core/tools`(또는 `nexum-ai/core`)의 `createNexumToolResolverChain`, `NexumToolResolver`, `NexumToolResolveContext`를 사용하거나, `nexum-ai/function-calling/resolver`의 `createNexumFunctionCallingToolResolver`로 기존 Group을 감쌀 수 있습니다(`priority`와 `executable` 스위치 지원).

## 내장 Group과 기본 파일 도구

내장 Group은 `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem`, `browser.readonly`, `shell`, `orchestration`입니다. 중복되는 Git, Web, 구형 Workspace Group은 더 이상 배포되지 않으며, 별도의 `nexum-ai/web` Runtime에는 영향을 주지 않습니다.

`filesystem` Group은 읽기 전용이며 `filesystem_read`, `filesystem_list`, `filesystem_search`를 노출하므로 Application의 기본 파일 도구와 이름이 겹치지 않습니다. Application Runtime의 기본 Session 도구 카탈로그는 별도로 Session 작업 디렉터리 안에서 동작하는 `read`, `write`, `delete`, `list`, `search`를 제공하며 Host Port와 Permission Policy를 거칩니다(`read`/`list`/`search`는 `read` 권한, `write`/`delete`는 `write` 권한에 매핑). 이전 `edit`는 호환 실행 별칭으로만 남고 기본 모델 카탈로그에는 포함되지 않습니다.

Tool 정의와 결과는 프로토콜 직렬화 가능하며, 구현은 구체적인 파일시스템·DB·HTTP 클라이언트·모델 SDK가 아닌 추상 capability Port를 받습니다.

## Group 사전 등록, 가시성 필터와 이름 충돌 우선순위

호스트는 `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)`으로 특정 Session에 Group을 미리 등록하고 `runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)`로 Session 단위 Group 가시성 필터를 설치할 수도 있습니다. 이 필터는 미리 등록된 Function Calling Group에만 적용되며, Resolver Chain이 만든 binding은 자체 실행기를 가지므로 Group 가시성 필터를 거치지 않습니다.

이름이 충돌하면 Skill이 선언한 Session Tool은 기존처럼 전역 Tool보다 우선하며, **호스트의 전역 내장 도구는 같은 이름의 Function Calling Group이나 Resolver 도구보다 우선합니다**. 예를 들어 호스트에 내장 `attachment_search`와 `attachment_read`가 설정되어 있다면, `createAttachmentToolResolver`가 ready 첨부를 매칭하기 시작해도 두 도구의 스키마와 실행 경로는 바뀌지 않습니다. 충돌하지 않는 `attachment_list`, `attachment_status` 같은 Resolver 도구는 정상적으로 추가됩니다.

CSV는 제한된 범위의 `csv_inspect`, `csv_sample`, `csv_query`, `csv_aggregate`를 제공하며 구조화된 컬럼·필터·페이지네이션 커서·집계 measures만 받고 임의 SQL은 받지 않습니다. 큰 첨부 파일은 Session별 첨부 워크스페이스에 남고 필요할 때 제한된 결과로 읽힙니다.

저장소 검증 명령: `bun test --cwd packages/nexum-function-calling` 및 `bun run --cwd packages/nexum-function-calling typecheck`.
