# 컨텍스트 압축

[English](context-compaction.md) · [简体中文](context-compaction.zh-CN.md) · [繁體中文](context-compaction.zh-TW.md) · [日本語](context-compaction.ja-JP.md) · [Español](context-compaction.es.md) · [Português (Brasil)](context-compaction.pt-BR.md)

Nexum은 모델 요청 전에 모델이 실제로 보게 될 입력을 로컬에서 추정하고, 임계값에 도달하면 먼저 컨텍스트를 압축합니다. 임계값은 모델 컨텍스트 창을 기준으로 동적으로 계산하며 공급자의 tokenizer나 원격 token 계산 API를 호출하지 않습니다.

## 기본 정책

```text
outputReserve = 유효하고 contextWindow보다 작은 maxOutputTokens
                그렇지 않으면 floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

예를 들어 `16,000` 창은 `10,240`, `32,000` 창에서 최대 출력이 `4,000`이면 `22,400`입니다. 유효한 창을 알 수 없거나 잘못되면 `256,000 token`을 대체 컨텍스트 창으로 사용하고 그 30%인 `76,800 token`을 출력으로 예약하므로 임계값은 `143,360 token`입니다. 이는 공급자의 실제 tokenizer나 한도를 의미하는 값이 아니라 정책 값입니다.

## 계산 범위

로컬 추정에는 시스템·사용자·어시스턴트 메시지, 사고 과정, 도구 호출과 결과, 도구 정의, tool choice, 첨부 파일, 프로토콜 오버헤드가 포함됩니다. 이미지·오디오·파일은 base64 바이트를 일반 텍스트처럼 세지 않고 제한된 추정을 사용합니다. 어댑터와 프로토콜별 추정기도 동기식 로컬 계산이어야 합니다.

이는 과금 usage가 아니라 압축 진입을 위한 보수적 신호입니다. 공급자의 최종 usage와 다를 수 있습니다.

## 어댑터와 UI

어댑터는 검증된 `contextWindow`와 `maxOutputTokens`를 preset에 제공할 수 있습니다. 애플리케이션은 이를 Session 모델 스냅샷에 저장하고 Core가 이후 단계마다 사용합니다. 알 수 없거나 잘못된 값은 안전하게 기본값으로 돌아갑니다. 양의 `compactionThreshold`는 자동 계산값을 덮어쓰며, `0`·음수·비유한 값은 자동 압축을 끕니다. 컨텍스트 초과 복구에서는 강제 압축을 수행할 수 있습니다.

압축 중에는 기존의 사고/진행 애니메이션을 재사용해야 하며 빈 화면만 보여서는 안 됩니다. 용량 정보가 없는 이전 스냅샷은 `256,000 token` 컨텍스트와 `76,800 token` 출력 예약으로 계속 동작합니다.
