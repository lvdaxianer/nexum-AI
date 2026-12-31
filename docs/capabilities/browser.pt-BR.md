# Browser Runtime

[English](browser.md) · [简体中文](browser.zh-CN.md) · [繁體中文](browser.zh-TW.md) · [Español](browser.es.md) · [日本語](browser.ja-JP.md) · [한국어](browser.ko-KR.md) · Português (Brasil)

Browser é um módulo opcional do Nexum composto pelo Browser Contract do Core, pelo Runtime/Tool Catalog da Application e pelos adaptadores do Integrations. Sem configuração `browser`, o Runtime não cria sessões de navegador, Browser Tools nem conexões MCP extras. Todos os adaptadores MCP-backed e o passthrough compartilham o único MCP Registry injetado pela Application.

## Modo normalized

`normalized` mapeia o Provider escolhido para Browser Tools padrão: `browser_snapshot`, `browser_inspect_batch`, `browser_navigate`, `browser_click`, `browser_fill`, `browser_press`, `browser_scroll`, `browser_wait`, `browser_screenshot`, `browser_console_messages`, `browser_network_requests`, `browser_request` e `browser_login`. O descriptor de capacidades do adaptador define quais ferramentas entram no catálogo; capacidades não declaradas retornam `browser_unsupported_capability`.

### Inspeção em lote de URLs independentes

`browser_inspect_batch` executa `navigate -> observe` em ordem para cada URL. Só entra no catálogo do modelo quando o adaptador escolhido declara `browser.navigate` e `browser.observe`.

O escalonador do Core (`createNexumBrowserBatchScheduler` e `NEXUM_BROWSER_BATCH_DEFAULTS` em `nexum-ai/core`) usa limites padrão: no máximo 2 itens por lote, orçamento de 6 s, admission cost 8 e no máximo 1 nova tentativa por item falho. Cada URL custa 2 de admission cost; a nova tentativa executa apenas o item atual e não soma admission cost. Uma chamada aceita até 32 URLs de até 2.048 caracteres cada.

Cada item devolve `completed`, `failed` ou `pending` com duração, tentativas e observação. A falha de um item não descarta os demais; o status geral é `completed`, `partial` ou `failed`. Cancelamento externo deixa apenas itens não iniciados como `pending`, e usuário, senha, parâmetros sensíveis de query e fragmento da URL são mascarados.

O lote nunca agrupa click, fill, press, login nem requisições arbitrárias. Ações com estado continuam em passo único e exigem o `observationID` e a `revision` mais recentes.

## Adaptadores normalized

| Adapter ID | Provider | Backend | Descrição |
| --- | --- | --- | --- |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | Reutiliza um Server MCP conectado; ações e capturas seguem `tools/list` |
| `browserbase` | Browserbase | `headless-remote` | Reutiliza o CDP Transport do host; sem fallback local |

`chrome-devtools`, `browser-use-mcp` e `browserbase` suportam apenas `normalized`. O host registra o adaptador e o escolhe explicitamente com `adapterSelection`; não há troca automática de Provider nem fallback silencioso para navegador local.

No exemplo de Playwright MCP, o Transport MCP e as credenciais ficam no host; o adaptador apenas referencia um `serverID` já conectado:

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

`adapterRegistryOwnership` é `borrowed` por padrão. Use `owned` somente quando o Registry for exclusivo deste Runtime, para que `runtime.close()` o feche depois de fechar sessões e backends Browser. Um Registry compartilhado nunca é fechado antes da hora.

Cada Browser Session é vinculada a um workspace e opcionalmente a uma owner Session. Ao apagar a owner Session, as páginas/sessões Browser são fechadas antes de remover o escopo MCP da Session; ao fechar o Runtime, os recursos restantes seguem a mesma fronteira. Eventos Browser entram no EventSink via `browser.events`, e capturas grandes retornam referência do `NexumBrowserArtifactStore`.

### Diagnóstico, requisições e login limitados

- `browser_console_messages` e `browser_network_requests` retornam até 500 entradas e 8 KiB de texto, removendo usuário, senha e parâmetros sensíveis das URLs de Network.
- `browser_request` permite apenas `GET`, `POST`, `PUT`, `PATCH` e `DELETE` via HTTP(S), corpo de até 64 KiB e timeout de até 30 s. Headers brutos ou sensíveis são recusados; headers de resposta são mascarados e respostas acima do limite retornam erro estável.
- `browser_login` aceita somente `credentialRef`, `loginURL` opcional e timeout, nunca senha, cookie, storage ou token. O segredo é resolvido dentro da fronteira de credenciais do host.
- Tudo passa por ownership de Session/Workspace e Browser Permission, e só é exposto com capacidade declarada. A configuração guarda apenas `credentialRef` (por exemplo `browserbase/api-key`); `browser_login` do browser-use MCP precisa corresponder a esse `credentialRef`.

## Modo passthrough

Quando um Server MCP não tem adaptador normalizado ou você precisa de ferramentas específicas do fornecedor, exponha apenas esse Server:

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

Passthrough reutiliza o MCP Registry e o Session Tool Runtime sem disfarçar MCP Tools como Browser Contract. Entram apenas ferramentas que correspondem a `serverID`, `scope` e à visibilidade da Session; sem configuração, o comportamento MCP normal continua. A permissão usa `mcp.call` no recurso `mcp://<server>/<tool>`, mantendo o isolamento por binding da Session. Registro MCP, OAuth, Credential Store e atualização de ferramentas não mudam.

## Limites de segurança e capacidade

- O host escolhe o adaptador; o modelo não troca de Provider nem há fallback.
- Credenciais, cookies, storage, header Authorization e Transport MCP nunca entram na configuração do adaptador.
- Ações carregam `observationID` e `revision` do snapshot; referências antigas retornam `browser_observation_stale`.
- Ferramentas proprietárias ou não mapeadas permanecem em Passthrough em vez de ampliar o Browser Contract do Core.
