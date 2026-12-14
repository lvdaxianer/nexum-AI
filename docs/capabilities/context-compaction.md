# Context compaction

[简体中文](context-compaction.zh-CN.md) · [繁體中文](context-compaction.zh-TW.md) · [日本語](context-compaction.ja-JP.md) · [한국어](context-compaction.ko-KR.md) · [Español](context-compaction.es.md) · [Português (Brasil)](context-compaction.pt-BR.md)

Nexum compacts conversation context locally before a model request when the estimated model-visible input is large enough. The policy is model-window-aware and does not call a provider tokenizer or token-counting endpoint.

## Default policy

For a model with a verified context window:

```text
outputReserve = maxOutputTokens when valid and smaller than contextWindow
                otherwise floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

Examples:

- `contextWindow = 16,000` → threshold `10,240`
- `contextWindow = 32,000`, `maxOutputTokens = 4,000` → threshold `22,400`

If the adapter does not provide a valid context window, Nexum assumes a fallback context window of `256,000` tokens and reserves `76,800` tokens (30%) for output. The resulting fallback compression threshold is `143,360` tokens. These are policy values, not claims about the provider's real tokenizer or context limit.

## What is counted

The local estimator counts the model-visible prompt, including system and user messages, assistant text, reasoning, tool calls, tool results, tool definitions, tool choice, attachments, and protocol overhead. Image, audio, and file attachments use bounded estimates rather than counting encoded bytes as ordinary text. Provider- or protocol-specific local estimators may refine the estimate; they must remain synchronous and local.

The estimate is an admission signal, not billing usage. It is intentionally conservative and may differ from the provider's final usage number.

## Adapter contract

An adapter may publish verified `contextWindow` and `maxOutputTokens` values in its preset. The application copies those values into the immutable Session model snapshot, and Core uses the snapshot for every subsequent step. Unknown or invalid values fall back safely. No remote token-counting API is required or permitted for this policy.

Explicit `compactionThreshold` remains available for controlled integrations:

- a positive value overrides the calculated threshold;
- `0`, a negative value, or a non-finite value disables automatic compaction;
- provider context-overflow recovery can still force compaction.

## Execution and UI state

Automatic compaction runs before the next model step:

1. Core estimates the complete prompt locally.
2. Core publishes `context.compaction.started`.
3. The compaction port creates a summary and keeps the configured recent messages.
4. Core publishes `context.compaction.completed` or `context.compaction.failed`.
5. The model step continues with the compacted history.

Surfaces should reuse their existing thinking/progress indicator while compaction is in progress. They should never leave the composer blank without a state. A failed compaction is observable and recoverable according to the normal Session failure/retry flow.

## Compatibility

Older Session snapshots may not contain capacity metadata. They continue to work with the `256,000`-token fallback context, `76,800`-token output reserve, and the same local estimator. Adding a tokenizer package or provider API is not required to adopt this policy.
