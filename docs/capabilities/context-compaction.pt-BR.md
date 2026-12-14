# Compactação de contexto

[English](context-compaction.md) · [简体中文](context-compaction.zh-CN.md) · [繁體中文](context-compaction.zh-TW.md) · [日本語](context-compaction.ja-JP.md) · [한국어](context-compaction.ko-KR.md) · [Español](context-compaction.es.md)

O Nexum estima localmente a entrada visível para o modelo antes de cada solicitação e compacta o contexto quando ela atinge o limite. O limite depende da janela do modelo e não chama o tokenizer do provedor nem uma API remota de contagem.

## Política padrão

```text
outputReserve = maxOutputTokens válido e menor que contextWindow
                caso contrário floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

Uma janela de `16.000` gera o limite `10.240`; uma janela de `32.000` com `4.000` tokens de saída gera `22.400`. Se a janela for desconhecida ou inválida, usa-se uma janela de contexto de fallback de `256.000 tokens`, reservam-se `76.800 tokens` (30%) para saída e o limite resultante é `143.360 tokens`. Esses são valores de política, não afirmações sobre o tokenizer ou o limite real do provedor.

## O que é contado

O estimador local inclui mensagens do sistema, usuário e assistente, raciocínio, chamadas e resultados de ferramentas, definições de ferramentas, tool choice, anexos e overhead do protocolo. Imagens, áudio e arquivos usam estimativas limitadas; bytes base64 não são contados como texto comum. Estimadores específicos do adaptador ou protocolo também devem ser síncronos e locais.

A estimativa serve para admissão e compactação, não para cobrança, e pode ser diferente do usage final do provedor.

## Adaptadores e UI

Um adaptador pode publicar `contextWindow` e `maxOutputTokens` verificados no preset. A aplicação copia esses valores para o snapshot imutável do modelo da Session e o Core os usa em cada etapa. Valores desconhecidos ou inválidos usam o fallback com segurança. Um `compactionThreshold` positivo explícito substitui o cálculo; `0`, valores negativos ou não finitos desativam a compactação automática. A recuperação de estouro de contexto ainda pode forçar a compactação.

Durante a compactação, a interface deve reutilizar a animação existente de pensamento/progresso, sem deixar apenas uma área em branco. Snapshots antigos sem capacidade continuam funcionando com a janela de contexto de fallback de `256.000 tokens` e a reserva de saída de `76.800 tokens`.
