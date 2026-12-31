# Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [Documentación](docs/README.md) · [Inicio rápido](QUICKSTART.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**Independiente de la UI · Protocol-first · Componible**

Nexum es un Agent Runtime independiente de la UI, basado primero en el protocolo y componible. Separa la semántica del runtime, los adaptadores de entorno, la composición de aplicaciones, los protocolos de red y las Surface orientadas al usuario, para que un mismo Agent pueda reutilizarse en Web, Desktop, TUI, CLI o una aplicación interna.

Nexum no es un producto de chat completo atado a una sola UI ni una clase `Agent` gigante que contiene todas las capacidades. Ofrece valores predeterminados razonables y permite reemplazar el modelo, el almacenamiento, el Host, la conexión MCP, el cliente de protocolo o la UI.

### La abstracción es el núcleo

Cada preocupación —semántica, almacenamiento, modelo, protocolo y UI— vive detrás de un Port reemplazable. Compones un Runtime eligiendo implementaciones en los límites, sin hacer fork de un framework.

![Demo en vivo de Nexum: aprobación de permisos, modo Goal y subagentes en paralelo](docs/assets/readme/goal-permission-subagents.gif)

Grabación real del workbench: una llamada a herramienta se pausa para la aprobación
estructurada de permisos; después, el modo Goal ejecuta subagentes en paralelo de forma
autónoma y recopila sus resultados, todo renderizado por la ChatSurface integrable.
[Versión MP4](docs/assets/readme/goal-permission-subagents.mp4).

## Aspectos destacados

![Subagentes en Nexum: el Agent principal delega la revisión de código y las pruebas smoke a dos Sessions hijas en paralelo](docs/assets/readme/subagent-demo.gif)

Una sola grabación muestra toda la historia: el Agent principal razona, delega dos tareas independientes a Sessions hijas, sigue sus estados en vivo y recopila los resultados finales. Todo se renderiza con la ChatSurface integrable. [Versión MP4](docs/assets/readme/subagent-demo.mp4).

- **Diseñado para componerse** — cinco capas (Core, Persistence, Integrations, Application y Protocol/Surface), cada una detrás de un Port reemplazable; cambia el modelo, el almacenamiento, el transporte o la UI sin tocar la semántica del runtime. Consulta [cómo se dividen los módulos](#cómo-se-dividen-los-módulos).
- **Subagentes en paralelo** — el Agent principal delega trabajo independiente a Sessions hijas mediante `subagent`, `subagent_fork` y `subagent_collect`; ChatSurface muestra estados en vivo, transcripciones de solo lectura y resultados recopilados. Consulta [Usar subagentes](QUICKSTART.md#use-subagents).
- **Sessions que sobreviven a los reinicios** — un inbox durable y un registro de eventos ordenado con cursores SSE permiten reanudar desde `lastSequence` después de un fallo, desconexión o despliegue.
- **Permisos impuestos por Core** — las llamadas de herramientas peligrosas se pausan para aprobación mediante un protocolo estructurado, en lugar de depender del prompt.
- **Tools y Skills bajo demanda** — Function Calling perezoso basado en Skills: catálogos por Session; MCP, HTTP y funciones JavaScript locales comparten el contrato `NexumToolBinding`; paquetes Plugin de primera clase agrupan Skills, Functions, Workflows y Hooks de ciclo de vida tras una única activación `@plugin`, con un plugin integrado de orquestación de requisitos.
- **Browser Runtime en dos modos** — `normalized` (contrato Browser estándar) o `passthrough` MCP opcionales, cuatro adaptadores elegidos explícitamente (`playwright-mcp`, `chrome-devtools`, `browser-use-mcp`, `browserbase`) e inspección por lotes adaptativa y acotada `browser_inspect_batch`, todo sobre un único MCP Registry compartido.
- **Libertad de modelos** — actualiza el registro de modelos del runtime por HTTP y usa un pipeline multimodal de dos etapas para imágenes y documentos.
- **Un paquete, todas las Surface** — instala `npm install nexum-ai`, integra `ChatSurface` en tu aplicación o publica CLI, TUI y HTTP/SSE desde el mismo Runtime.

## Conceptos clave

- **Function Calling perezoso basado en Skills** — catálogos resueltos por Session; Providers diferidos hasta que se necesitan
- **Paquetes Plugin de primera clase** — activación `@plugin` única para Skills, Functions, Workflows y Hooks; plugin de orquestación integrado
- **Ciclo de vida de orquestación recuperable** — Runtime recibe el plan validado por el Plugin, persiste Run/Task/Dispatch/Outbox junto con Sessions hijas aisladas y valida cada `WorkerDone`. Despierta automáticamente la Session padre después de cada settlement: terminar una ronda del modelo no significa terminar el objetivo. Mantiene hasta 8 hijos detrás de una barrera, continúa hasta que cada tarea tenga estado terminal y evidencia, y hace que los settlements duplicados, la recuperación tras reinicio y la cancelación converjan de forma idempotente; el trabajo terminado permanece review-ready hasta un `integrate` o `cleanup` explícito.
- **Durable Inbox** — admisión persistente antes de ejecutar; reanudación desde `lastSequence` tras caídas
- **Permisos impuestos por protocolo** — llamadas peligrosas pausan en Core y esperan una decisión estructurada
- **Goal Mode** — ejecución autónoma supervisada por Session: gestiona automáticamente Permissions y Questions, y un GoalRun persistente solo converge con evidencia de verificación; las preguntas normales no entran en el bucle de objetivo y los límites OS/Host/Sandbox siguen siendo obligatorios

## Por qué Nexum

La mayoría de los frameworks de Agent te entregan un bucle de chat y dejan la recuperación, los permisos, las herramientas y la integración de UI en tus manos. Nexum ofrece esas preocupaciones como semántica de runtime componible:

| Preocupación | Framework típico de Agent | Nexum |
| --- | --- | --- |
| Fallo o reinicio durante una tarea | Se pierde el estado del bucle en memoria | Inbox durable y registro de eventos ordenado; recuperación desde `lastSequence` |
| Llamada peligrosa a una herramienta | Guardrails a nivel de prompt | Políticas de permisos impuestas por Core y protocolo de aprobación |
| Exposición de herramientas | Todas las herramientas en cada prompt | Catálogos por Session; Providers con carga diferida |
| Integración de UI | UI propiedad del framework | Protocolo independiente de UI; integra `ChatSurface` o crea tu propia Surface |
| Cambio de modelo | Cambios de código y nuevo despliegue | Registro de modelos del runtime actualizado por HTTP |

### Diseñado para componerse

- Cinco capas —Core, Persistence, Integrations, Application y Protocol/Surface— detrás de Ports reemplazables.
- Protocol-first: contratos versionados `nexum.runtime.v1`; Client depende de Protocol, nunca de Core o Server.
- Un Runtime sirve Web, Desktop, TUI, CLI o una aplicación interna.

### Sessions que sobreviven a los reinicios

- La entrada se admite de forma durable en un inbox de Session recuperable antes de comenzar la ejecución.
- Los eventos ordenados con cursores SSE permiten reanudar desde `lastSequence` después de una desconexión o reinicio.
- La compactación del contexto produce resúmenes recuperables; las solicitudes de Permission y Question pausan la ejecución hasta recibir una decisión.

![Aprobación de permisos en el workbench](docs/assets/readme/en-permission.png)

### Tools cargadas bajo demanda
- Los metadatos de adjuntos también alimentan la Tool Resolver Chain: el host registra `NexumToolResolver` explícitamente (`toolResolvers` o `runtime.registerToolResolver`) y Runtime resuelve bindings aislados por Session antes de cada solicitud (las fábricas preconstruidas exigen `dataSource`; importar no inyecta Tools)
- Las herramientas base de workspace son `read`/`write`/`delete`/`list`/`search` (`edit` es solo un alias legado); los nombres integrados del host tienen precedencia sobre duplicados de Function Calling

- Las Skills declaran las herramientas que necesitan en frontmatter; los Providers del Host se mantienen perezosos hasta que una Session resuelve su catálogo.
- El modelo solo ve las herramientas relevantes para la Session actual, y los cambios de una Skill se aplican en la siguiente solicitud al modelo.
- MCP, HTTP y las funciones JavaScript locales comparten un contrato `NexumToolBinding` y los mismos límites de permisos, timeout y cancelación. Los paquetes Plugin de primera clase combinan Skills, Functions, Workflows y Hooks de ciclo de vida tras una única activación `@plugin`; el plugin integrado de orquestación descompone requisitos en subagentes paralelos y el razonamiento del modelo del plugin se transmite en vivo a la UI.

![Registro de Skills validadas](docs/assets/readme/en-skills.png)

### Libertad de modelos

- Registro de modelos del runtime: actualiza modelos por HTTP, sondea capacidades y usa códigos de error estables con retry y backoff configurables.
- Pipeline multimodal de dos etapas: un vision model analiza las imágenes antes de que el task model vea el prompt; DOCX, PDF, CSV y XLSX se analizan localmente.
- El role prompt global y el prompt por Session permanecen separados y componibles.

![Configuración de modelos del runtime con parser multimodal](docs/assets/readme/en-model.png)

### Un paquete, todas las Surface

- Ejecuta `npm install nexum-ai` una vez e importa solo lo necesario mediante subpaths ESM tipados.
- El componente `ChatSurface` integrable se adapta al contenedor, admite temas claro/oscuro y variables CSS, no exige un layout de página fijo y ofrece un checkbox opcional de Goal mode por Session. Goal mode gestiona automáticamente Permissions y Questions, exige evidencia de verificación para completar el objetivo y mantiene las fronteras duras de OS, Host y Sandbox.
- CLI, TUI y un Server HTTP/SSE salen del mismo Runtime.

### Browser Runtime: dos modos e inspección por lotes

Browser es un módulo opcional explícito: sin configuración `browser`, Runtime no crea ninguna Browser Session, Browser Tool ni conexión MCP adicional. Los adaptadores respaldados por MCP y passthrough comparten el mismo MCP Registry inyectado por Application.

- **Separación entre `normalized` y `passthrough`**: `normalized` usa `browser.adapterRegistry` y `browser.adapterSelection: { adapterID, mode: "normalized" }` para exponer solo las herramientas `browser_*` correspondientes a las capacidades declaradas del adaptador y oculta las herramientas MCP crudas de ese Server en el catálogo del modelo. `passthrough` (`browser.passthrough: { serverID, scope? }`) expone las herramientas `mcp__...` originales filtradas por `serverID` y `scope` opcional. Las llamadas passthrough se normalizan a la acción de permiso `mcp.call` y el recurso `mcp://<server>/<tool>`, manteniendo el aislamiento del binding por Session.
- **Cuatro adaptadores `normalized`**: `playwright-mcp`, `chrome-devtools`, `browser-use-mcp` y `browserbase` (`createPlaywrightMcpBrowserAdapter`, `createChromeDevToolsBrowserAdapter`, `createBrowserUseMcpBrowserAdapter` y `createBrowserbaseBrowserAdapter` en `nexum-ai/integrations`). Solo el host elige el adaptador; el modelo no puede cambiar de Provider y un fallo nunca hace fallback silencioso a otro Provider ni a un navegador local.
- **Diagnóstico y peticiones acotadas, y login seguro**: Console y Network devuelven resúmenes limitados y redactados (hasta 500 entradas y 8 KiB de texto); `browser_request` limita métodos HTTP(S), body (≤64 KiB) y timeout (≤30 s) y redacta Headers; `browser_login` solo acepta `credentialRef`, resuelto en el límite de credenciales del host. Cada Browser Session está ligada a workspace y a una owner Session opcional, con limpieza idempotente al eliminarse la owner Session o cerrarse el Runtime.
- **`browser_inspect_batch` para URLs independientes**: solo entra en el catálogo si el adaptador elegido declara explícitamente `browser.navigate` y `browser.observe`. Ejecuta `navigate -> observe` en orden mediante un planificador adaptativo con límites (por defecto: ≤2 elementos por lote, presupuesto de 6 s, 8 admission cost y como máximo 1 reintento extra por elemento fallido), admite hasta 32 URLs (≤2.048 caracteres cada una) y devuelve `completed`/`failed`/`pending` por elemento y `completed`/`partial`/`failed` global. El fallo de un elemento no descarta los demás, se redactan usuario, contraseña, parámetros sensibles y fragmento de la URL, y las acciones con estado (click, fill, press, login) siguen siendo de un solo paso con `observationID` y `revision` actualizados.

Consulta [Browser Runtime](docs/capabilities/browser.es.md) para configuración, ciclo de vida y límites de seguridad completos.

## Nexum frente a Pi, OpenCode y Claude Code

Pi, OpenCode y Claude Code son coding Agents terminal-first que instalas y usas directamente. Nexum es un **Agent Runtime integrable y protocol-first** para equipos que construyen sus propios productos de Agent, aunque también ofrece CLI, TUI y ChatSurface desde el mismo Runtime. La tabla resume las diferencias según la documentación pública a finales de 2026.

| Dimensión | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| Enfoque principal | Agent Runtime independiente de UI + UI integrable | Agent Harness mínimo y autoextensible | Coding Agent open source completo | Coding Agent comercial pulido |
| Licencia y coste | MIT; trae tu propia clave de modelo | MIT; trae tu propia clave de modelo | MIT; BYOK, modelos locales o Zen/Go | Propietario; suscripción a Claude o uso de API |
| Modelos | 9 adaptadores oficiales y 50 presets para OpenAI (Responses), Anthropic (Messages), DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral y Gemini; Provider Catalog; endpoints compatibles personalizados; registro actualizado por HTTP | 15+ Providers; cambio de modelo a mitad de sesión | 75+ Providers mediante Models.dev, incluidos modelos locales | Anthropic Claude (API, Bedrock, Vertex) |
| Integración y Surface | Protocolo HTTP/SSE, `ChatSurface` Web Component, CLI/TUI | TUI, print/JSON, RPC, SDK Node en proceso | TUI, Web/Desktop, IDE/ACP, `@opencode/client` | CLI, extensiones IDE, `-p` headless, Claude Agent SDK (TS/Python) |
| Tools, MCP y Skills | Function Calling perezoso basado en Skills (catálogos por Session, Providers diferidos); MCP + OAuth; Skills; búsqueda/lectura Web opcional; paquetes Plugin de primera clase (Skills + Functions + Workflows + Hooks + Loop Hooks) con activación `@plugin` y enrutamiento por lenguaje natural; plugin integrado de orquestación de requisitos; razonamiento del modelo del plugin transmitido en vivo a la UI | 4 herramientas base (`read`, `write`, `edit`, `bash`); extensiones TS + Skills; MCP integrado/de extensión | Conjunto completo, MCP, Skills, plugins | Conjunto completo, MCP, Skills, Hooks, plugins |
| Subagentes | `subagent`, `subagent_fork`, `subagent_collect` integrados con UI en vivo; el plugin de orquestación descompone requisitos en child Sessions paralelas detrás de una barrera de completación durable: asentamiento WorkerDone persistido, recuperación y reinicio idempotentes, reanudación del padre tras cada asentamiento | No integrados; se añaden por extensiones/paquetes | Agent principal integrado + subagentes en segundo plano | Subagentes integrados, fork de subagentes, Agent Teams |
| Permisos y recuperación | Aprobación impuesta por Core; inbox durable + registro ordenado de eventos (`lastSequence`) | Sin ventanas de aprobación por defecto; sesiones JSONL en árbol (`/tree`) | Reglas de permisos, modos Build/Plan, snapshots locales | Permisos granulares, Hooks, Worktrees, `/rewind` |
| Runtime y almacenamiento | Bun `>=1.4.4`; Ports de Memory, File, SQLite o PostgreSQL | Node.js; árboles de sesión JSONL locales | Cliente/servidor (Bun) + persistencia local | Node.js; sesiones locales + nube |
| Multimodal | Visión nativa mediante adaptadores; pipeline opcional de visión en dos etapas; DOCX, PDF, CSV y XLSX locales | Entrada de imágenes mediante el modelo seleccionado | Entrada de imagen/PDF mediante el modelo seleccionado | Entrada de imagen/PDF optimizada para Claude |
| **Ventajas** | Arquitectura limpia de cinco capas de Ports; protocolo versionado que puede usar cualquier UI/lenguaje; `ChatSurface` integrable; adaptadores oficiales + Provider Catalog; persistencia DB intercambiable con recuperación ante fallos; permisos impuestos por Core; paquetes Plugin de primera clase con hooks de ciclo de vida y orquestación durable integrada (barrera WorkerDone persistida, asentamiento idempotente) | Minimalismo radical (4 herramientas, prompt diminuto) que reduce tokens; autoedición mediante extensiones TS + paquetes npm/git; ramificación de sesiones en árbol; modos flexibles TUI/RPC/SDK | El mayor ecosistema open source del grupo; 75+ Providers + modelos locales; TUI, Web, Desktop e IDE/ACP maduros; servicio cliente/servidor; Agents, subagentes, MCP y Skills integrados | Cooptimización estrecha entre modelo y harness para Claude; Hooks, Skills, Worktrees, rewind y Agent Teams pulidos; Agent SDK oficial TS/Python; sólida integración IDE/CI |
| **Desventajas** | Ecosistema aún pequeño en 1.0; Runtime/Server/CLI requieren Bun (sin objetivo de servidor Node.js aún); catálogo de Providers menor que OpenCode (9 oficiales y 50 modelos frente a 75+); la TUI es funcional más que líder | Sin subagentes ni modo Plan integrados; sin puertas de permisos ni sandbox por defecto (requiere extensiones); almacenamiento JSONL local en lugar de backend multi-cliente; sin UI de chat web integrable | Monorepo de producto completo en lugar de una librería ligera de chat integrable; las versiones mayores pueden romper la API del servidor (p. ej., migración 2.0); la composición es menos flexible que los Ports de Nexum | Código cerrado y ligado a modelos Anthropic; sin endpoints OpenAI compatibles ni modelos locales arbitrarios; requiere plan de pago o presupuesto de API; el runtime no es un protocolo abierto y neutral |
| **Ideal para** | Construir tus propios productos Agent Web, Desktop o internos con UI de chat integrable, protocolo versionado, DB intercambiable y recuperación durable | Desarrolladores que quieren un harness de terminal mínimo y personalizable en TypeScript con mínimo overhead de prompt | Coding diario en terminal, IDE o Desktop con un Agent open source maduro e independiente del modelo | Equipos comprometidos con Anthropic Claude que quieren el Agent empresarial más pulido listo para usar |

## ¿Por qué el nombre Nexum?

`Nexum` significa “conexión” o “vínculo”. El Runtime conecta la semántica del Agent, las capacidades del entorno, los protocolos y las Surface de interacción. Se llama simplemente Nexum porque el proyecto trata de componer y reutilizar estas piezas, no de una UI o un tipo de Agent concreto.

## Inicio rápido

Instala el paquete publicado con `npm install nexum-ai`, compón un Runtime o integra `ChatSurface` en tu aplicación. Para instalación, configuración de modelos, permisos, prompts, subagentes y ejemplos de composición, consulta la **[Guía de inicio rápido](QUICKSTART.md)**.

### Crear una Session con Goal Mode

Pasa `goalMode: true` al crear una Session para activar Goal mode de inmediato;
si omites el campo, el valor predeterminado es `false`:

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode es ejecución supervisada, no una promesa de confiar en la siguiente respuesta del modelo. Para un Goal persistente, `successCriteria` explícitos, criterios de aceptación de orquestación estructurada o trabajo hijo pendiente, Runtime crea en la admisión un único `GoalRun` durable y lo reutiliza (congela `objective` y `criteria[]`, y solo acepta `evidence[]` estructurada del límite de verificación). `session.completed` solo se permite con verificación superada, evidencia no vacía y todos los criterios congelados cumplidos; el trabajo incompleto o recuperable reanuda el mismo GoalRun, la falta repetida de progreso pasa a `needs_attention` y la cancelación o el fallo irrecuperable detienen la continuación automática.

Las preguntas normales sin un Goal durable terminan al responderse y no entran en el bucle de auto-continuación. El Workbench por defecto ya no ejecuta una llamada implícita a un modelo de clasificación de intención antes de los prompts normales: la entrada va directa al modelo principal (el plugin requirement-orchestration sigue disponible para activación explícita). En Goal mode se adoptan valores por defecto razonables para decisiones inferibles, las Questions estructuradas se responden automáticamente y una confirmación de plan como “¿empiezo?” se trata como ejecución ya autorizada y avanza al primer paso. El trabajo con efectos externos irreversibles, límites de seguridad explícitos o reglas de negocio no inferibles puede pausar para esperar al usuario; los límites duros de OS/Host/Sandbox se mantienen.

Los eventos terminales indican con `continuationAvailable` (`run.failed`, `session.failed`, `run.settled`) si existe contexto seguro para reanudar. ChatSurface separa espera de entrada del usuario, espera de permiso, recuperación, fallo reanudable, fallo no reanudable y los motivos de supervisión de Goal, y congela los temporizadores de tarea cuando el run llega a un estado terminal del que no puede continuar.

## ¿Qué problema resuelve Nexum?

Una aplicación de Agent suele contener preocupaciones que cambian a velocidades diferentes:

- semántica del runtime, como coding loops, Sessions, compactación de contexto, permisos y Skills;
- capacidades del entorno, como modelos, archivos, Shell, bases de datos, eventos y MCP;
- límites de transporte, como HTTP, SSE y llamadas en proceso;
- Surface de presentación, como Web, Desktop, TUI, CLI o un sistema empresarial.

Nexum mantiene estas preocupaciones independientes, comprensibles y reemplazables. Core posee la semántica, Persistence e Integrations ofrecen capacidades del entorno, Application compone el runtime, Protocol/Client/Server exponen un límite y Surface renderiza el estado.

### Errores tipados, progreso de tareas y permisos

- **Contrato de error tipado** — Core exporta `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` y los conjuntos `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` (por ejemplo `NEXUM_MODEL_NETWORK_ERROR` y el respaldo `NEXUM_INTERNAL_ERROR`). Los eventos terminales llevan `error` junto a `failureCode`, y los errores HTTP pueden incluir `error` junto a `errorCode`, `message` y `traceId`. `NexumClientError.error` expone diagnóstico seguro, `retryable`, `recoverable` y `recoveryAction` sin credenciales, prompts ni stacks.
- **Resultado de Goal y continuación** — `session.recovery.pending` usa `recovery: "goal_supervisor"` para la continuación supervisada; solo `session.completed` con `data.goalVerified === true` indica objetivo verificado. `run.failed`, `session.failed` y `run.settled` incluyen `continuationAvailable` para indicar si existe reanudación segura. Los prompts normales del Workbench ya no llaman a un modelo oculto de clasificación de intención.
- **Panel visual de progreso** — `orchestration.task.updated` lleva `{ planID, task, progress }`. ChatSurface muestra una barra plegable y estados, dependencias, actividad y fallos por tarea; sin plan de orquestación muestra el progreso de subagentes directos. Los snapshots antiguos no pisan estados más nuevos ni reactivan tareas terminales.
- **Regla de acceso completo** — una regla global explícita `{ action: "*", resource: "*", effect: "allow" }` permite herramientas peligrosas sin degradar a `ask`, mientras `deny` explícito sigue teniendo prioridad. Los límites duros de OS, Host y Sandbox se mantienen.

## ¿Qué puede hacer Nexum?

- coding loops en streaming, tool calls, resultados, continuación y estados terminales;
- creación, recuperación, actualización, cancelación, continuación y concurrencia de Sessions;
- admisión durable de prompts mediante una cola de Session recuperable;
- capacidades de archivos, Shell, workspace y Host con comprobaciones de permisos;
- Questions estructuradas, solicitudes de Permission, pausas seguras y reanudación;
- contexto de proyecto, historial de mensajes, presupuestos de contexto, compaction y recovery;
- descubrimiento, registro, validación, invocación y eventos de actualización de Skills;
- modelos compatibles con OpenAI, configuración, sondeo de capacidades y catálogos de Providers;
- registro, descubrimiento, llamadas y ciclo OAuth de MCP Servers;
- Browser Runtime opcional con modos `normalized`/`passthrough`, cuatro adaptadores elegidos por el host, diagnóstico/peticiones acotados y login por `credentialRef`, además de `browser_inspect_batch` adaptativo;
- Ports reemplazables para Memory, Persistence, Event y Protocol;
- envelopes JSON, capabilities, eventos ordenados, entrega SSE, errores estables y recuperación tras reinicio.

Estas capacidades sirven para coding Agents, asistentes internos, workbenches de automatización, trabajos de larga duración, Agents de terminal y componentes de chat integrables.

## Cómo se dividen los módulos

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · enterprise app   │
│ layout, interacción y proyección de estado                    │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: Protocol · Client · Server              │
│ contratos versionados, envelopes, errores, eventos y HTTP/SSE │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime Composer, Skill, Tool y Question         │
│ orchestration                                                 │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: runtime semantics       │  │ Environment: Persistence     │
│ Loop · Session · Permission   │  │ · Integrations               │
│ Context · Skill · Memory      │  │ File/Memory/SQLite/Model/Host│
└──────────────────────────────┘  └─────────────────────────────┘
```

La regla central de dependencias es que Core no importa paquetes de implementación; Persistence e Integrations implementan Ports; Application compone; Client no depende de Core ni Server; y Surface no duplica el Agent loop. Consulta los detalles en [Arquitectura de módulos](docs/architecture/module-boundaries.md).

## Enlaces directos de documentación

Salta directamente a la guía o referencia que necesites, o empieza por el [Centro de documentación](docs/README.es.md) para seguir una ruta guiada.

| Categoría | Enlaces directos |
| --- | --- |
| **Primeros pasos** | [Guía de inicio rápido (EN)](QUICKSTART.md) · [Ejemplos de composición](docs/examples/README.zh-CN.md) · [Tutorial de chat full-stack](docs/examples/full-stack-chat.zh-CN.md) |
| **Modelos y herramientas** | [Modelos y runtime](docs/capabilities/model-runtime.es.md) · [Adaptadores y límites de tokens](docs/capabilities/model-adapters.es.md) · [Funciones JS locales](docs/capabilities/local-functions.es.md) · [Integraciones externas](docs/capabilities/integrations.es.md) · [Browser Runtime](docs/capabilities/browser.es.md) |
| **Capacidades del Agent** | [Session](docs/capabilities/session.zh-CN.md) · [Eventos, SSE y progreso de tareas](docs/capabilities/events.es.md) · [Contexto e historial](docs/capabilities/context-and-history.zh-CN.md) · [Skills](docs/capabilities/skills.zh-CN.md) · [Ciclo de vida MCP](docs/capabilities/mcp.zh-CN.md) |
| **Extensibilidad y Web** | [Guía de integración de Plugins](docs/capabilities/plugin-integration.zh-CN.md) · [Referencia de Plugins (EN)](docs/capabilities/plugins.md) · [Búsqueda Web opcional (EN)](QUICKSTART.md#optional-web-access) |
| **UI e interacción** | [Protocolo de interacción UI](docs/ui/interaction-protocol.zh-CN.md) · [Permission](docs/ui/permission.zh-CN.md) · [Question](docs/ui/question.zh-CN.md) · [Estados y fiabilidad de UI](docs/ui/states.zh-CN.md) · [Estilos y temas](docs/ui/theming.zh-CN.md) |
| **Paquetes y referencia de API** | [Índice de API de módulos](docs/modules/README.zh-CN.md) · [Core](docs/modules/nexum-core.zh-CN.md) · [Application](docs/modules/nexum-application.zh-CN.md) · [Chat Surface](docs/modules/nexum-chat-surface.zh-CN.md) · [Guía de Runtime API](apis/README.es.md) ([contrato completo](apis/nexum.md)) |
| **Arquitectura** | [Límites de módulos](docs/architecture/module-boundaries.zh-CN.md) · [Flujo del runtime](docs/architecture/runtime-flow.zh-CN.md) |

Los documentos de capacidades tienen espejos en chino simplificado o inglés; usa el enlace de idioma en la parte superior de cada página para cambiar.

### Suscripción a eventos, reconexión y paneles de progreso

Toda la guía de eventos está reunida en una sola página: [Eventos, SSE y progreso de tareas](docs/capabilities/events.es.md):

- **Suscripción y reconexión**: [Suscripción rápida y cursores](docs/capabilities/events.es.md#2-quick-subscription) (Client `session.events()` y `curl -N`), además de las reglas de recuperación con `state.lastSequence`, `Last-Event-ID`, `onGap` y `410`.
- **Eventos y campos de progreso**: catálogo completo (sección 4) y campos clave (sección 5), incluidos `session.started`, `run.started`, `tool.started` / `tool.completed` y `session.recovery.pending`.
- **Combinar snapshots de Goal / Orchestration / task**: `orchestration.plan.accepted` / `worker_done` / `plan.completed` son registros del **Execution Journal** (lectura por HTTP, sección 6), no eventos SSE. El progreso agregado sale de `state.orchestrations.verifiedTasks / totalTasks` y el detalle por hijo de `subagent.list` (sección 7).
- **Ejemplo completo ejecutable**: consulta el [ejemplo completo del panel de progreso](docs/capabilities/events.es.md#9-complete-task-progress-panel-example).

## Validación de estabilidad de tareas largas (objetivo de 12 horas)

El 2026-12-16 realizamos una validación de estabilidad de tareas largas con
objetivo de 12 horas para un escenario de entrega empresarial de WorkOS en una
única Session persistente, con Goal Mode activado y el documento de requisitos
adjunto. **En 12 horas se atendieron 588.425 solicitudes con cero errores 5xx en
el servidor y un pico de 377 RPS; las tres clases de fallo inyectadas (pausa de
PostgreSQL, cierre de conexión y terminación forzada del proceso) se
autorrecuperaron en segundos, con el estado de salud estable en todo momento.**

> **En resumen**: una única Session persistente sostuvo una carga mixta de
> tareas largas con 40–50 clientes concurrentes durante 12 horas, completó 27
> rondas automáticas (5 proyectos × 20 tareas cada una) con todas las
> verificaciones superadas y resistió tres fallos inyectados sin impacto visible
> para el usuario.

| Dimensión | Métrica | Valor observado | Notas |
| --- | --- | ---: | --- |
| Errores del servicio | Respuestas 5xx | **0** | Cero errores de servidor en 588.425 solicitudes en 12 horas |
| Volumen | Solicitudes observadas | **588.425** | Total del muestreador |
| Rendimiento | RPS | **Pico 377** | Medido bajo una carga mixta de 40–50 clientes concurrentes |
| Concurrencia | Clientes simultáneos | **40–50** | Carga mixta de tareas largas |
| Recuperación | Pausa de PostgreSQL | **8,1–12,1 s** | Se recuperó el estado de salud |
| Recuperación | Cierre de conexión | **Unos 3 s** | La espera del pool volvió a 0 |
| Recuperación | Terminación forzada / reinicio gradual | **4,2–4,3 s** | El estado de salud siguió correcto |
| Continuidad de Session | Session persistente | **1 Session** | La reconexión del Runtime y la compactación recuperaron objetivo, hechos y métricas |
| Ciclos largos | Ciclos completados | **11** | 8 tareas por ciclo; flujo de estados 8/8 |
| Ejecución por lotes | Rondas automáticas | **r1–r27 completas; r28 iniciada** | 5 proyectos × 20 tareas por ronda; estado 100/100, 100 comentarios, 40 etiquetas, 10 hitos, 100 aprobaciones, 0 invariantes |
| Estado de ejecución | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | Instantánea de observación |
| Errores contados | Total / clase | **5.230 / todos 4xx** | 0 errores 5xx del servicio |
| Infraestructura | PostgreSQL | 16, Docker, puerto 35432 | `shared_buffers=128MB` |
| Pila de ejecución | API / worker / host | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / macOS de 10 núcleos | Tomcat 200 hilos; HikariCP 20 conexiones |
| Recursos | Base de datos / exportaciones / disco libre | 1,1 GB / 17 GB / 135 GB | Instantánea de observación |
| Verificación | Pruebas automatizadas | 44/44 superadas | Incluye la corrección de restore |
| Seguimiento | Conteo de notificaciones | Esperado +2, observado +1 | Semántica del evento pendiente |

## Estado del proyecto

Nexum incluye actualmente capas componibles de Core, Persistence, Integrations, Application, Protocol, Server, Client y Surface. Hay implementaciones o entradas de verificación para Persistence de archivos y SQLite, HTTP/SSE, CLI, permisos, Questions, Skills, MCP y recuperación de ejecución. El proyecto sigue evolucionando mediante Ports reemplazables y protocolos versionados.

## Archivos adjuntos

Extensiones compatibles: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz y .tgz.


Nexum admite texto, configuración, código fuente, Markdown, CSV, DOC/DOCX y PDF, además de ZIP, TAR, TAR.GZ y TGZ. ChatSurface mantiene un archivo en línea solo si no supera 64 KiB y su contenido estimado no supera 8.000 tokens; las imágenes siguen siendo adjuntos multimodales en línea con límite de tamaño.

Los archivos grandes se suben a un workspace de adjuntos administrado por el Runtime y aislado por Session, separado del workspace del proyecto. La carga usa chunks binarios reanudables de unos 8 MiB, idempotencia, checksum y consulta de estado; el Prompt solo contiene la referencia, nunca un Base64 grande ni la ruta absoluta del servidor.

El modelo recupera recursos bajo demanda mediante búsqueda léxica acotada y lecturas por archivo/rango de líneas. Cada resultado incluye metadatos de origen y límites; el archivo completo no entra automáticamente en el contexto. No se admiten OCR, RAR, 7z, archivos cifrados ni extracción recursiva de archivos anidados.

## Módulos Function Calling

Instala un único paquete público e importa herramientas protocol-first desde `nexum-ai/function-calling` y sus subpaths `/csv`, `/attachment`, `/workspace`, `/git`, `/browser`, `/web`, `/shell` y `/orchestration`. Se incluyen en la compilación, pero no se inyectan automáticamente al Agent: registra explícitamente cada Tool o Group para la Session objetivo. CSV ofrece operaciones estructuradas y acotadas (`inspect`, `sample`, `query`, `aggregate`) sin SQL arbitrario; los Groups de escritura y ejecución requieren capabilities explícitas.
## Licencia

MIT
