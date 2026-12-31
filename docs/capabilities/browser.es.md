# Browser Runtime

[English](browser.md) · [简体中文](browser.zh-CN.md) · [繁體中文](browser.zh-TW.md) · Español · [日本語](browser.ja-JP.md) · [한국어](browser.ko-KR.md) · [Português (Brasil)](browser.pt-BR.md)

Browser es un módulo opcional de Nexum formado por el Browser Contract de Core, el Runtime/Tool Catalog de Application y los adaptadores de Integrations. Sin configuración `browser`, Runtime no crea sesiones de navegador, herramientas Browser ni conexiones MCP adicionales. Todos los adaptadores basados en MCP y `passthrough` comparten el único MCP Registry inyectado por Application.

## Modo normalized

`normalized` asigna el Provider elegido a herramientas estándar: `browser_snapshot`, `browser_inspect_batch`, `browser_navigate`, `browser_click`, `browser_fill`, `browser_press`, `browser_scroll`, `browser_wait`, `browser_screenshot`, `browser_console_messages`, `browser_network_requests`, `browser_request` y `browser_login`. El descriptor de capacidades del adaptador determina las herramientas visibles; una capacidad no declarada devuelve `browser_unsupported_capability`.

### Inspección por lotes de URLs independientes

`browser_inspect_batch` ejecuta `navigate -> observe` en orden por URL. Solo entra en el catálogo del modelo si el adaptador elegido declara `browser.navigate` y `browser.observe`.

El planificador de Core (`createNexumBrowserBatchScheduler` y `NEXUM_BROWSER_BATCH_DEFAULTS` en `nexum-ai/core`) aplica límites por defecto: máximo 2 elementos por lote, presupuesto de 6 s, 8 de admission cost y como máximo 1 reintento extra por elemento fallido. Cada URL cuesta 2 unidades de admisión; un reintento solo repite el elemento actual y no suma admission cost. Una llamada admite hasta 32 URLs de 2.048 caracteres como máximo.

Cada elemento devuelve `completed`, `failed` o `pending` con duración, intentos y observación. Un fallo no descarta los demás resultados; el estado global es `completed`, `partial` o `failed`. La cancelación externa deja `pending` únicamente los elementos no iniciados, y se redactan usuario, contraseña, parámetros sensibles y fragmento de la URL.

El lote nunca agrupa click, fill, press, login ni peticiones arbitrarias. Las acciones con estado siguen siendo de un solo paso y exigen el `observationID` y `revision` más recientes.

## Adaptadores normalized

| Adapter ID | Provider | Backend | Descripción |
| --- | --- | --- | --- |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | Reutiliza un Server MCP conectado; acciones y capturas según `tools/list` |
| `browserbase` | Browserbase | `headless-remote` | Reutiliza el CDP Transport del host; sin fallback local |

`chrome-devtools`, `browser-use-mcp` y `browserbase` solo admiten `normalized`. El host registra el adaptador y lo selecciona explícitamente con `adapterSelection`; nunca hay cambio automático de Provider ni fallback silencioso a un navegador local.

Con Playwright MCP, el Transport MCP y las credenciales pertenecen al host; el adaptador solo referencia un `serverID` ya conectado:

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

`adapterRegistryOwnership` vale `borrowed` por defecto. Usa `owned` solo si el Registry pertenece exclusivamente a este Runtime, para que `runtime.close()` lo cierre después de cerrar sesiones y backends Browser. Un Registry compartido nunca se cierra anticipadamente.

Cada Browser Session está ligada a un workspace y, opcionalmente, a una owner Session. Al borrar la owner Session se cierran sus páginas/sesiones Browser antes de retirar el scope MCP de Session; al cerrar Runtime se liberan los recursos restantes. Los eventos Browser llegan a EventSink mediante `browser.events`, y las capturas devuelven una referencia de `NexumBrowserArtifactStore`.

### Diagnóstico, peticiones y login acotados

- `browser_console_messages` y `browser_network_requests` devuelven hasta 500 entradas y 8 KiB de texto, eliminando usuario, contraseña y parámetros sensibles de las URLs de Network.
- `browser_request` solo admite `GET`, `POST`, `PUT`, `PATCH` y `DELETE` sobre HTTP(S), cuerpos de hasta 64 KiB y timeouts de hasta 30 s. No admite headers crudos o sensibles; los headers de respuesta se redactan y una respuesta excesiva devuelve un error estable.
- `browser_login` acepta únicamente `credentialRef`, `loginURL` opcional y timeout, nunca contraseñas, cookies, storage o tokens. El secreto se resuelve en la frontera de credenciales del host.
- Todo pasa por ownership de Session/Workspace y Browser Permission, y solo se expone con capacidad declarada. La configuración guarda solo `credentialRef` (por ejemplo `browserbase/api-key`); `browser_login` de browser-use MCP debe coincidir con ese `credentialRef`.

## Modo passthrough

Cuando un Server MCP no tiene adaptador normalizado o necesitas herramientas propietarias, expón solo ese Server:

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

Passthrough reutiliza el MCP Registry y el Session Tool Runtime sin disfrazar herramientas MCP como Browser Contract. Solo entran las herramientas que cumplen `serverID`, `scope` y visibilidad de Session. Sin `browser.passthrough` se mantiene el comportamiento MCP habitual. La identidad de permiso es `mcp.call` sobre `mcp://<server>/<tool>`, con aislamiento por binding de Session; no cambia el registro MCP, OAuth, Credential Store ni el refresco de herramientas.

## Seguridad y límites de capacidades

- El host elige el adaptador; el modelo no puede cambiar de Provider ni hay fallback.
- Credenciales, cookies, storage, Authorization y Transport MCP nunca entran en la configuración del adaptador.
- Las acciones llevan `observationID` y `revision` del snapshot; una referencia antigua devuelve `browser_observation_stale`.
- Las herramientas propietarias o no mapeadas permanecen en Passthrough en lugar de ampliar el Browser Contract de Core.
