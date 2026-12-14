# Compresión de contexto

[English](context-compaction.md) · [简体中文](context-compaction.zh-CN.md) · [繁體中文](context-compaction.zh-TW.md) · [日本語](context-compaction.ja-JP.md) · [한국어](context-compaction.ko-KR.md) · [Português (Brasil)](context-compaction.pt-BR.md)

Nexum estima localmente la entrada visible para el modelo antes de cada solicitud y compacta el contexto cuando alcanza el umbral. El umbral depende de la ventana del modelo y no llama al tokenizer del proveedor ni a una API remota de conteo.

## Política predeterminada

```text
outputReserve = maxOutputTokens válido y menor que contextWindow
                si no, floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

Una ventana de `16.000` produce `10.240`; una ventana de `32.000` con `4.000` tokens de salida produce `22.400`. Si la ventana es desconocida o inválida, se asume una ventana de respaldo de `256.000 tokens`, se reservan `76.800 tokens` (30%) para la salida y el umbral resultante es `143.360 tokens`. Son valores de política, no afirmaciones sobre el tokenizer o el límite real del proveedor.

## Qué se cuenta

El estimador local incluye mensajes del sistema, usuario y asistente, razonamiento, llamadas y resultados de herramientas, definiciones de herramientas, tool choice, adjuntos y sobrecarga del protocolo. Las imágenes, el audio y los archivos usan estimaciones acotadas; los bytes base64 no se cuentan como texto normal. Los estimadores específicos del adaptador o protocolo también deben ser síncronos y locales.

La estimación sirve para decidir la compactación, no para facturación, y puede diferir del usage final del proveedor.

## Adaptadores y estado de UI

Un adaptador puede publicar `contextWindow` y `maxOutputTokens` verificados en su preset. La aplicación los copia al snapshot inmutable del modelo de la Session y Core los usa en cada paso. Los valores desconocidos o inválidos vuelven al fallback sin riesgo. Un `compactionThreshold` positivo explícito sobrescribe el cálculo; `0`, un valor negativo o no finito desactiva la compactación automática. La recuperación por desbordamiento aún puede forzarla.

Durante la compactación, la interfaz debe reutilizar la animación existente de pensamiento/progreso y no dejar una pantalla vacía. Los snapshots antiguos sin capacidad siguen funcionando con la ventana de respaldo de `256.000 tokens` y la reserva de salida de `76.800 tokens`.
