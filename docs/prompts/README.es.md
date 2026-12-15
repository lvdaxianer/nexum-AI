# Arquitectura de prompts y matriz de relaciones de Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Este documento independiente describe cómo Nexum combina prompts, contexto y Tool Definitions. Define la responsabilidad, el alcance, el momento de inyección, la persistencia y las reglas de composición de cada capa, además del flujo de delegación de subAgentes dirigido por el modelo.

## Principios básicos

Nexum no convierte todas las instrucciones en un único prompt gigante. Antes de cada solicitud al modelo, Runtime combina fuentes independientes:

```text
contexto del producto
  + política de rol predeterminada
  + rol global personalizado
  + prompt de Session
  + política de idioma
  + política de Agent mode
  + instrucciones de Skills activadas
  + contexto del proyecto
  + historial canónico y entrada actual
  + Tool Definitions
  = una solicitud al modelo
```

- La política de rol predeterminada es la base de Runtime y nunca se elimina mediante un rol personalizado.
- El rol global personalizado se añade. Sirve para el rol del producto, tono, idioma y convenciones del equipo.
- El prompt de Session solo afecta a una Session y define el alcance y el formato de la tarea actual.
- El modelo entiende la complejidad y decide si delegar; Runtime garantiza la política, la disponibilidad de `subagent` / `subagent_fork`, la ejecución, los permisos y la recuperación.
- Las Tool Definitions no son system prompts, pero forman parte de la solicitud y determinan las acciones disponibles.

## Matriz de relaciones

| Capa | Fuente | Responsabilidad | Alcance | Inyección | Persistencia | Regla de reemplazo | source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Contexto del producto | `packages/nexum-core/src/prompts/product-context.txt` | Límites del producto y semántica de Runtime | Todos los Runtime / Sessions | Cada solicitud | No | Capa base | `runtime:product-context` |
| Rol predeterminado | `packages/nexum-core/src/prompts/default-role.txt` | Rol, descomposición, complejidad, subAgentes y verificación | Todos los Runtime / Sessions | Cada solicitud | No | No lo elimina el rol personalizado | `runtime:default-role` |
| Rol global personalizado | `rolePrompt.update({ prompt })` | Rol común, tono, idioma y convenciones | Todas las Sessions de un Runtime | Cada solicitud | Role Prompt Store | Se añade al rol predeterminado | `runtime:custom-role` |
| Prompt de Session | `sessionPrompt` / `session.update` | Alcance, restricciones y formato actual | Una Session | Cada solicitud de esa Session | Metadatos de Session | Se añade a las políticas de Runtime | `session:prompt` |
| Política de idioma | `language-*.txt` | Idioma de salida y razonamiento | Una Session | Cada solicitud | Se guarda locale/profile; el texto es temporal | La selecciona el locale | `runtime:language-profile` |
| Agent mode | `agent-mode-plan.txt` | Restricciones y archivo del modo Plan | Ejecución actual | Solo en Plan | Se guarda el modo; el texto es temporal | Solo cuando está activo | `runtime:agent-mode` |
| Instrucciones de Skill | `SKILL.md` de la Skill | Flujo especializado y límites | Skills activadas por el Prompt | Tras resolver Skills | Puede persistir el registro; no el texto normalmente | Requiere activación y permiso | `skill:<skill-id>` |
| Contexto del proyecto | Project Context Port | Hechos, reglas y referencias del repositorio | Proyecto y Session actuales | Según necesidad | No por defecto | Controlado por sus fuentes | ID de la fuente |
| Historial canónico | Message Store | Mensajes previos y hechos durables | Una Session | Cada solicitud | Sí | No lo reemplazan prompts temporales | source del mensaje |
| Entrada actual | `prompt({ text })` | Tarea de este Prompt | Un Prompt | Después de admission | Sí | No aplica | mensaje de usuario |
| Prompts dinámicos | límites, continuación, adjuntos y compaction | Estado de ejecución y recuperación | Step / run actual | Solo cuando corresponde | Solo los summaries durables | Lo decide el estado de Runtime | ID de Runtime |
| Tool Definition | registros Local / Skill / MCP / Plugin | Acciones, argumentos y límites | Session / solicitud actual | Antes de cada step | No | No se eliminan las herramientas de orquestación | nombre de tool |

## Orden lógico de composición

```text
1. runtime:product-context
2. runtime:default-role
3. runtime:custom-role       (si existe)
4. session:prompt             (si existe)
5. runtime:language-profile
6. runtime:agent-mode         (solo Plan)
7. skill:<skill-id>           (solo activadas)
8. contexto del proyecto
9. historial canónico + entrada actual

Las Tool Definitions se envían aparte:
read / write / edit / shell / Skill / MCP / Plugin / subagent / subagent_fork
```

El contexto y la compaction pueden reorganizar el historial; esta secuencia expresa responsabilidades, no un formato de serialización idéntico para todos los adaptadores.

## Flujo de subAgente dirigido por el modelo

```text
tarea compleja
  -> Runtime inyecta la política predeterminada
  -> el modelo entiende complejidad y límites independientes
  -> llama a subagent / subagent_fork
  -> validación de Tool y permisos
  -> creación de una child Session independiente
  -> ejecución y resultado del hijo
  -> el modelo padre compara, verifica e integra
```

No es una coincidencia de palabras clave. Es Tool Calling dirigido por el modelo. Runtime mantiene la política predeterminada, conserva las herramientas de orquestación en catálogos explícitos y controla permisos, cancelación, recuperación y settlement de las Sessions hijas.

## Dónde colocar cada requisito

| Requisito | Capa recomendada | Ejemplo |
| --- | --- | --- |
| Principios para todas las tareas | Rol predeterminado / Runtime policy | Dividir el trabajo complejo y verificar resultados |
| Hábitos del equipo | Rol global personalizado | Responder en español |
| Límite de la tarea actual | Prompt de Session | Modificar solo el core |
| Procedimiento especializado | Skill | Revisión de migraciones |
| Hechos y reglas del repositorio | Contexto del proyecto | `AGENTS.md` |
| Objetivo actual | Prompt del usuario | Implementar el login |
| Capacidades ejecutables | Tool / Plugin / MCP | Archivos, Shell, subAgentes |

## Lista de depuración

Si el modelo no llama a un subAgente, comprobar:

1. si la capability `subagent` está habilitada;
2. si la solicitud contiene `runtime:default-role`;
3. si el rol predeterminado contiene reglas de complejidad y delegación;
4. si el catálogo contiene `subagent` o `subagent_fork`;
5. si el modelo seleccionado soporta Tool Calling;
6. si permisos, concurrencia, profundidad, timeout o estado de la Session padre lo rechazaron.

## Referencias de implementación

- [Rol predeterminado](../../packages/nexum-core/src/prompts/default-role.txt)
- [Coding Loop](../../packages/nexum-core/src/index.ts)
- [Local Tools](../../packages/nexum-application/src/local-tools.ts)
- [Catálogo de Tools de Session](../../packages/nexum-application/src/session-tool-runtime.ts)
