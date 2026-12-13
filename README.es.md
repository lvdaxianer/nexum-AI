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

![Workbench de Nexum: respuesta en streaming y llamadas a herramientas](docs/assets/readme/en-streaming.png)

## Aspectos destacados

![Subagentes en Nexum: el Agent principal delega la revisión de código y las pruebas smoke a dos Sessions hijas en paralelo](docs/assets/readme/subagent-demo.gif)

Una sola grabación muestra toda la historia: el Agent principal razona, delega dos tareas independientes a Sessions hijas, sigue sus estados en vivo y recopila los resultados finales. Todo se renderiza con la ChatSurface integrable. [Versión MP4](docs/assets/readme/subagent-demo.mp4).

- **Diseñado para componerse** — cinco capas (Core, Persistence, Integrations, Application y Protocol/Surface), cada una detrás de un Port reemplazable; cambia el modelo, el almacenamiento, el transporte o la UI sin tocar la semántica del runtime. Consulta [cómo se dividen los módulos](#cómo-se-dividen-los-módulos).
- **Subagentes en paralelo** — el Agent principal delega trabajo independiente a Sessions hijas mediante `subagent`, `subagent_fork` y `subagent_collect`; ChatSurface muestra estados en vivo, transcripciones de solo lectura y resultados recopilados. Consulta [Usar subagentes](QUICKSTART.md#use-subagents).
- **Sessions que sobreviven a los reinicios** — un inbox durable y un registro de eventos ordenado con cursores SSE permiten reanudar desde `lastSequence` después de un fallo, desconexión o despliegue.
- **Permisos impuestos por Core** — las llamadas de herramientas peligrosas se pausan para aprobación mediante un protocolo estructurado, en lugar de depender del prompt.
- **Tools y Skills bajo demanda** — catálogos de herramientas por Session; MCP, HTTP y funciones JavaScript locales comparten el contrato `NexumToolBinding`.
- **Libertad de modelos** — actualiza el registro de modelos del runtime por HTTP y usa un pipeline multimodal de dos etapas para imágenes y documentos.
- **Un paquete, todas las Surface** — instala `npm install nexum-ai`, integra `ChatSurface` en tu aplicación o publica CLI, TUI y HTTP/SSE desde el mismo Runtime.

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

- Las Skills declaran las herramientas que necesitan en frontmatter; los Providers del Host se mantienen perezosos hasta que una Session resuelve su catálogo.
- El modelo solo ve las herramientas relevantes para la Session actual, y los cambios de una Skill se aplican en la siguiente solicitud al modelo.
- MCP, HTTP y las funciones JavaScript locales comparten un contrato `NexumToolBinding` y los mismos límites de permisos, timeout y cancelación.

![Registro de Skills validadas](docs/assets/readme/en-skills.png)

### Libertad de modelos

- Registro de modelos del runtime: actualiza modelos por HTTP, sondea capacidades y usa códigos de error estables con retry y backoff configurables.
- Pipeline multimodal de dos etapas: un vision model analiza las imágenes antes de que el task model vea el prompt; DOCX, PDF, CSV y XLSX se analizan localmente.
- El role prompt global y el prompt por Session permanecen separados y componibles.

![Configuración de modelos del runtime con parser multimodal](docs/assets/readme/en-model.png)

### Un paquete, todas las Surface

- Ejecuta `npm install nexum-ai` una vez e importa solo lo necesario mediante subpaths ESM tipados.
- El componente `ChatSurface` integrable se adapta al contenedor, admite temas claro/oscuro y variables CSS, no exige un layout de página fijo y ofrece un checkbox opcional de Goal mode por Session. Goal mode aprueba automáticamente permisos ask-only, pero conserva los deny explícitos y las comprobaciones de seguridad Host/Sandbox.
- CLI, TUI y un Server HTTP/SSE salen del mismo Runtime.

## Nexum frente a Pi, OpenCode y Claude Code

Pi, OpenCode y Claude Code son coding Agents terminal-first que instalas y usas directamente. Nexum es un **Agent Runtime integrable y protocol-first** para equipos que construyen sus propios productos de Agent, aunque también ofrece CLI, TUI y ChatSurface desde el mismo Runtime.

| Dimensión | Nexum | Pi | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| Enfoque principal | Runtime independiente de UI + UI integrable | Agent harness mínimo y extensible | Coding Agent open source completo | Coding Agent comercial pulido |
| Modelos | Endpoints compatibles con OpenAI; registro HTTP | Muchos Providers | Muchos Providers mediante Models.dev | Anthropic Claude |
| Integración y Surface | HTTP/SSE, `ChatSurface`, CLI/TUI | TUI, RPC, Node SDK | TUI, Web/Desktop, IDE/ACP | CLI, IDE, headless, SDK |
| Tools, MCP y Skills | Catálogos perezosos por Session; MCP + OAuth | Herramientas básicas y extensiones | Conjunto completo, MCP, Skills | Tools, MCP, Skills, Hooks, Plugins |
| Permisos y recuperación | Aprobación en Core; inbox durable y eventos | Depende de extensiones | Reglas de permisos y snapshots | Permisos granulares, Hooks, Worktrees, rewind |
| Ideal para | Productos Agent propios Web, Desktop o internos | Harness de terminal mínimo | Coding diario en terminal, IDE o Desktop | Equipos centrados en Claude |

## ¿Por qué el nombre Nexum?

`Nexum` significa “conexión” o “vínculo”. El Runtime conecta la semántica del Agent, las capacidades del entorno, los protocolos y las Surface de interacción. Se llama simplemente Nexum porque el proyecto trata de componer y reutilizar estas piezas, no de una UI o un tipo de Agent concreto.

## Inicio rápido

Instala el paquete publicado con `npm install nexum-ai`, compón un Runtime o integra `ChatSurface` en tu aplicación. Para instalación, configuración de modelos, permisos, prompts, subagentes y ejemplos de composición, consulta la **[Guía de inicio rápido](QUICKSTART.md)**.

## ¿Qué problema resuelve Nexum?

Una aplicación de Agent suele contener preocupaciones que cambian a velocidades diferentes:

- semántica del runtime, como coding loops, Sessions, compactación de contexto, permisos y Skills;
- capacidades del entorno, como modelos, archivos, Shell, bases de datos, eventos y MCP;
- límites de transporte, como HTTP, SSE y llamadas en proceso;
- Surface de presentación, como Web, Desktop, TUI, CLI o un sistema empresarial.

Nexum mantiene estas preocupaciones independientes, comprensibles y reemplazables. Core posee la semántica, Persistence e Integrations ofrecen capacidades del entorno, Application compone el runtime, Protocol/Client/Server exponen un límite y Surface renderiza el estado.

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

## Documentación

Empieza por el [Centro de documentación de Nexum](docs/README.md).

- [Ejemplos de composición](docs/examples/README.md)
- [Capacidades](docs/capabilities/session.md)
- [Índice de API de módulos](docs/modules/README.md)
- [Referencia de la API del Runtime](apis/nexum.md)
- [Protocolos de interacción de UI](docs/ui/interaction-protocol.md)
- [Arquitectura](docs/architecture/module-boundaries.md)

Todas las páginas de uso público tienen un espejo en chino. Usa el enlace de idioma en la parte superior de cada página para cambiar; las versiones conservan las mismas secciones, ejemplos, nombres de módulos y referencias de API.

## Estado del proyecto

Nexum incluye actualmente capas componibles de Core, Persistence, Integrations, Application, Protocol, Server, Client y Surface. Hay implementaciones o entradas de verificación para Persistence de archivos y SQLite, HTTP/SSE, CLI, permisos, Questions, Skills, MCP y recuperación de ejecución. El proyecto sigue evolucionando mediante Ports reemplazables y protocolos versionados.

## Licencia

MIT
