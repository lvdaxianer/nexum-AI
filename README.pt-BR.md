# Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [Documentação](docs/README.md) · [Início rápido](QUICKSTART.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**Independente de UI · Protocol-first · Componível**

Nexum é um Agent Runtime independente de UI, orientado por protocolo e componível. Ele separa a semântica do runtime, os adaptadores de ambiente, a composição da aplicação, os protocolos de rede e as Surface voltadas ao usuário, para que o mesmo Agent possa ser reutilizado na Web, Desktop, TUI, CLI ou em uma aplicação interna.

Nexum não é um produto de chat completo preso a uma única UI, nem uma classe `Agent` gigante que contém todas as capacidades. Ele oferece padrões sensatos e permite substituir o modelo, armazenamento, Host, conexão MCP, cliente de protocolo ou UI.

### A abstração é o núcleo

Cada preocupação — semântica, armazenamento, modelo, protocolo e UI — fica atrás de um Port substituível. Você compõe um Runtime escolhendo implementações nas fronteiras, sem fazer fork de um framework.

![Demo ao vivo do Nexum: aprovação de permissão, modo Goal e subagentes em paralelo](docs/assets/readme/goal-permission-subagents.gif)

Gravação real do workbench: uma chamada de ferramenta pausa para aprovação estruturada de
permissão; em seguida, o modo Goal executa subagentes em paralelo de forma autônoma e coleta
seus resultados — tudo renderizado pela ChatSurface incorporável. [Versão MP4](docs/assets/readme/goal-permission-subagents.mp4).

## Destaques

![Subagentes no Nexum: o Agent principal delega revisão de código e testes smoke a duas Sessions filhas em paralelo](docs/assets/readme/subagent-demo.gif)

Uma gravação mostra toda a história: o Agent principal raciocina, delega dois trabalhos independentes a Sessions filhas, acompanha seus estados ao vivo e coleta os resultados finais. Tudo é renderizado pela ChatSurface incorporável. [Versão MP4](docs/assets/readme/subagent-demo.mp4).

- **Componível por design** — cinco camadas (Core, Persistence, Integrations, Application e Protocol/Surface), cada uma atrás de um Port substituível; troque o modelo, armazenamento, transporte ou UI sem tocar na semântica do runtime. Veja [como os módulos são divididos](#como-os-módulos-são-divididos).
- **Subagentes em paralelo** — o Agent principal delega trabalhos independentes a Sessions filhas usando `subagent`, `subagent_fork` e `subagent_collect`; a ChatSurface mostra estados ao vivo, transcrições somente leitura e resultados coletados. Veja [Usar subagentes](QUICKSTART.md#use-subagents).
- **Sessions que sobrevivem a reinicializações** — um inbox durável e um log de eventos ordenado com cursores SSE permitem retomar a partir de `lastSequence` após uma falha, desconexão ou deploy.
- **Permissões impostas pelo Core** — chamadas de ferramentas perigosas são pausadas para aprovação por meio de um protocolo estruturado, em vez de depender do prompt.
- **Tools e Skills sob demanda** — Function Calling lazy orientado a Skills: catálogos por Session; MCP, HTTP e funções JavaScript locais compartilham o contrato `NexumToolBinding`; pacotes Plugin de primeira classe reúnem Skills, Functions, Workflows e Hooks de ciclo de vida em uma única ativação `@plugin`, com um plugin integrado de orquestração de requisitos.
- **Browser Runtime em dois modos** — `normalized` (contrato Browser padrão) ou `passthrough` MCP opcionais, quatro adaptadores escolhidos explicitamente (`playwright-mcp`, `chrome-devtools`, `browser-use-mcp`, `browserbase`) e inspeção em lote adaptativa e limitada `browser_inspect_batch`, tudo sobre um único MCP Registry compartilhado.
- **Liberdade de modelo** — atualize o registro de modelos do runtime por HTTP e use uma análise multimodal em duas etapas para imagens e documentos.
- **Um pacote, todas as Surface** — instale `npm install nexum-ai`, incorpore `ChatSurface` na sua aplicação ou publique CLI, TUI e HTTP/SSE a partir do mesmo Runtime.

## Conceitos-chave

- **Function Calling lazy orientado a Skills** — catálogos resolvidos por Session; Providers sob demanda
- **Pacotes Plugin de primeira classe** — ativação `@plugin` única para Skills, Functions, Workflows e Hooks; plugin de orquestração integrado
- **Ciclo de vida de orquestração recuperável** — o Runtime recebe o plano validado pelo Plugin, persiste Run/Task/Dispatch/Outbox junto com Sessions filhas isoladas e valida cada `WorkerDone`. Ele desperta automaticamente a Session pai após cada settlement: terminar uma rodada do modelo não significa concluir o objetivo. Mantém até 8 filhos atrás de uma barreira, continua até cada tarefa ter estado terminal e evidência, e faz settlements duplicados, recuperação após reinício e cancelamento convergirem de forma idempotente; o trabalho concluído permanece review-ready até um `integrate` ou `cleanup` explícito.
- **Durable Inbox** — admissão persistente antes da execução; retomada a partir de `lastSequence` após quedas
- **Permissões impostas por protocolo** — chamadas perigosas pausam no Core e aguardam uma decisão estruturada
- **Goal Mode** — execução autônoma supervisionada por Session: trata Permissions e Questions automaticamente, e um GoalRun persistente só converge com evidência de verificação; perguntas comuns não entram no loop de objetivo e os limites de OS/Host/Sandbox continuam obrigatórios

## Por que Nexum

A maioria dos frameworks de Agent entrega um loop de chat e deixa recuperação, permissões, ferramentas e integração de UI para você. Nexum fornece essas preocupações como semântica de runtime componível:

| Preocupação | Framework de Agent típico | Nexum |
| --- | --- | --- |
| Falha ou reinício durante uma tarefa | O estado do loop em memória é perdido | Inbox durável e log de eventos ordenado retomam em `lastSequence` |
| Chamada perigosa de ferramenta | Guardrails no nível do prompt | Políticas de permissão impostas pelo Core e protocolo de aprovação |
| Exposição de ferramentas | Todas as ferramentas em cada prompt | Catálogos por Session; Providers carregados sob demanda |
| Integração de UI | UI pertencente ao framework | Protocolo independente de UI; incorpore `ChatSurface` ou crie sua própria Surface |
| Troca de modelo | Alteração de código e novo deploy | Registro de modelos do runtime atualizado por HTTP |

### Componível por design

- Cinco camadas — Core, Persistence, Integrations, Application e Protocol/Surface — atrás de Ports substituíveis.
- Protocol-first: contratos versionados `nexum.runtime.v1`; Client depende de Protocol, nunca de Core ou Server.
- Um Runtime atende Web, Desktop, TUI, CLI ou uma aplicação interna.

### Sessions que sobrevivem a reinicializações

- A entrada é admitida de forma durável em um inbox de Session recuperável antes do início da execução.
- Eventos ordenados com cursores SSE permitem retomar em `lastSequence` após desconexão ou reinício.
- A compactação de contexto produz resumos recuperáveis; solicitações de Permission e Question pausam a execução até uma decisão.

![Aprovação de permissão no workbench](docs/assets/readme/en-permission.png)

### Tools carregadas sob demanda
- Metadados de anexos também alimentam a Tool Resolver Chain: o host registra `NexumToolResolver` explicitamente (`toolResolvers` ou `runtime.registerToolResolver`) e Runtime resolve bindings isolados por Session antes de cada requisição (fábricas pré-construídas exigem `dataSource`; importar não injeta Tools)
- As ferramentas base de workspace são `read`/`write`/`delete`/`list`/`search` (`edit` é apenas alias legado); nomes embutidos do host têm precedência sobre duplicatas do Function Calling

- Skills declaram as ferramentas necessárias no frontmatter; os Providers do Host permanecem sob demanda até que uma Session resolva seu catálogo.
- O modelo vê apenas as ferramentas relevantes para a Session atual, e alterações de Skill são aplicadas na próxima solicitação ao modelo.
- MCP, HTTP e funções JavaScript locais compartilham um contrato `NexumToolBinding` e os mesmos limites de permissão, timeout e cancelamento. Os pacotes Plugin de primeira classe combinam Skills, Functions, Workflows e Hooks de ciclo de vida em uma única ativação `@plugin`; o plugin integrado de orquestração decompõe requisitos em subagentes paralelos e o raciocínio do modelo do plugin é transmitido ao vivo para a UI.

![Registro de Skills validadas](docs/assets/readme/en-skills.png)

### Liberdade de modelo

- Registro de modelos do runtime: atualize modelos por HTTP, consulte capacidades e use códigos de erro estáveis com retry e backoff configuráveis.
- Pipeline multimodal em duas etapas: um vision model analisa imagens antes que o task model receba o prompt; DOCX, PDF, CSV e XLSX são analisados localmente.
- O role prompt global e o prompt por Session permanecem separados e componíveis.

![Configuração de modelos do runtime com parser multimodal](docs/assets/readme/en-model.png)

### Um pacote, todas as Surface

- Execute `npm install nexum-ai` uma vez e importe apenas o necessário por subpaths ESM tipados.
- O `ChatSurface` incorporável é responsivo ao contêiner, oferece temas claro/escuro e variáveis CSS, não exige layout fixo e inclui checkbox opcional de Goal mode por Session. O Goal mode trata Permissions e Questions automaticamente, exige evidência de verificação para concluir o objetivo e mantém os limites rígidos de OS, Host e Sandbox.
- CLI, TUI e um Server HTTP/SSE saem do mesmo Runtime.

### Browser Runtime: dois modos e inspeção em lote

Browser é um módulo opt-in explícito: sem configuração `browser`, o Runtime não cria Browser Session, Browser Tool nem conexão MCP extra. Adaptadores MCP-backed e passthrough compartilham o mesmo MCP Registry injetado pela Application.

- **Separação entre `normalized` e `passthrough`**: `normalized` usa `browser.adapterRegistry` e `browser.adapterSelection: { adapterID, mode: "normalized" }` para expor somente as ferramentas `browser_*` correspondentes às capacidades declaradas pelo adaptador e remove as ferramentas MCP brutas desse Server do catálogo do modelo. `passthrough` (`browser.passthrough: { serverID, scope? }`) expõe as ferramentas `mcp__...` originais filtradas por `serverID` e `scope` opcional. Chamadas passthrough são normalizadas para a ação de permissão `mcp.call` e o recurso `mcp://<server>/<tool>`, preservando o isolamento do binding por Session.
- **Quatro adaptadores `normalized`**: `playwright-mcp`, `chrome-devtools`, `browser-use-mcp` e `browserbase` (`createPlaywrightMcpBrowserAdapter`, `createChromeDevToolsBrowserAdapter`, `createBrowserUseMcpBrowserAdapter` e `createBrowserbaseBrowserAdapter` em `nexum-ai/integrations`). Somente o host escolhe o adaptador; o modelo não pode trocar de Provider e falhas nunca fazem fallback silencioso para outro Provider ou navegador local.
- **Diagnóstico e requisições limitadas, e login seguro**: Console e Network retornam resumos limitados e redigidos (até 500 entradas e 8 KiB de texto); `browser_request` limita métodos HTTP(S), body (≤64 KiB) e timeout (≤30 s) e redige Headers; `browser_login` aceita apenas `credentialRef`, resolvido no limite de credenciais do host. Cada Browser Session é vinculada a workspace e a uma owner Session opcional, com limpeza idempotente ao remover a owner Session ou fechar o Runtime.
- **`browser_inspect_batch` para URLs independentes**: só entra no catálogo quando o adaptador escolhido declara explicitamente `browser.navigate` e `browser.observe`. Executa `navigate -> observe` em ordem por um escalonador adaptativo com limites (padrão: ≤2 itens por lote, orçamento de 6 s, 8 admission cost e no máximo 1 nova tentativa por item com falha), aceita até 32 URLs (≤2.048 caracteres cada) e retorna `completed`/`failed`/`pending` por item e `completed`/`partial`/`failed` geral. A falha de um item não descarta os demais, usuário, senha, parâmetros sensíveis e fragmento da URL são redigidos, e ações com estado (click, fill, press, login) continuam em etapa única com `observationID` e `revision` atualizados.

Veja [Browser Runtime](docs/capabilities/browser.pt-BR.md) para configuração, ciclo de vida e limites de segurança completos.

## Nexum versus Pi, OpenCode e Claude Code

Pi, OpenCode e Claude Code são coding Agents terminal-first que você instala e usa prontos. Nexum é um **Agent Runtime incorporável e protocol-first** para equipes que constroem seus próprios produtos de Agent, além de oferecer CLI, TUI e ChatSurface no mesmo Runtime. A tabela resume as diferenças com base na documentação pública até o fim de 2026.

| Dimensão | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| Foco principal | Agent Runtime independente de UI + UI incorporável | Agent Harness mínimo e autoextensível | Coding Agent open source completo | Coding Agent comercial refinado |
| Licença e custo | MIT; traga sua própria chave de modelo | MIT; traga sua própria chave de modelo | MIT; BYOK, modelos locais ou Zen/Go | Proprietário; assinatura Claude ou uso de API |
| Modelos | 9 adaptadores oficiais e 50 presets para OpenAI (Responses), Anthropic (Messages), DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral e Gemini; Provider Catalog; endpoints compatíveis personalizados; registro atualizado por HTTP | 15+ Providers; troca de modelo no meio da sessão | 75+ Providers via Models.dev, incluindo modelos locais | Anthropic Claude (API, Bedrock, Vertex) |
| Integração e Surface | Protocolo HTTP/SSE, `ChatSurface` Web Component, CLI/TUI | TUI, print/JSON, RPC, SDK Node em processo | TUI, Web/Desktop, IDE/ACP, `@opencode/client` | CLI, extensões de IDE, `-p` headless, Claude Agent SDK (TS/Python) |
| Tools, MCP e Skills | Function Calling lazy orientado a Skills (catálogos por Session, Providers sob demanda); MCP + OAuth; Skills; busca/leitura Web opcional; pacotes Plugin de primeira classe (Skills + Functions + Workflows + Hooks + Loop Hooks) com ativação `@plugin` e roteamento por linguagem natural; plugin integrado de orquestração de requisitos; raciocínio do modelo do plugin transmitido ao vivo para a UI | 4 ferramentas base (`read`, `write`, `edit`, `bash`); extensões TS + Skills; MCP integrado/de extensão | Conjunto completo, MCP, Skills, plugins | Conjunto completo, MCP, Skills, Hooks, plugins |
| Subagentes | `subagent`, `subagent_fork`, `subagent_collect` integrados com UI ao vivo; o plugin de orquestração decompõe requisitos em child Sessions paralelas atrás de uma barreira de conclusão durável: liquidação WorkerDone persistida, recuperação e reinício idempotentes, retomada do pai após cada liquidação | Não integrados; adicionados via extensões/pacotes | Agent principal integrado + subagentes em segundo plano | Subagentes integrados, fork de subagentes, Agent Teams |
| Permissões e recuperação | Aprovação imposta pelo Core; inbox durável + log ordenado de eventos (`lastSequence`) | Sem popups de aprovação por padrão; sessões JSONL em árvore (`/tree`) | Regras de permissão, modos Build/Plan, snapshots locais | Permissões granulares, Hooks, Worktrees, `/rewind` |
| Runtime e armazenamento | Bun `>=1.4.4`; Ports de Memory, File, SQLite ou PostgreSQL | Node.js; árvores de sessão JSONL locais | Cliente/servidor (Bun) + persistência local | Node.js; sessões locais + nuvem |
| Multimodal | Visão nativa via adaptadores; pipeline opcional de visão em duas etapas; DOCX, PDF, CSV e XLSX locais | Entrada de imagens pelo modelo selecionado | Entrada de imagem/PDF pelo modelo selecionado | Entrada de imagem/PDF otimizada para Claude |
| **Prós** | Arquitetura limpa de cinco camadas de Ports; protocolo versionado que qualquer UI/linguagem pode usar; `ChatSurface` pronta para incorporar; adaptadores oficiais + Provider Catalog; persistência DB trocável com recuperação de falhas; permissões impostas pelo Core; pacotes Plugin de primeira classe com hooks de ciclo de vida e orquestração durável integrada (barreira WorkerDone persistida, liquidação idempotente) | Minimalismo radical (4 ferramentas, prompt minúsculo) reduz tokens; autoedição via extensões TS + pacotes npm/git; ramificação de sessões em árvore; modos flexíveis TUI/RPC/SDK | Maior ecossistema open source do grupo; 75+ Providers + modelos locais; TUI, Web, Desktop e IDE/ACP maduros; serviço cliente/servidor; Agents, subagentes, MCP e Skills integrados | Co-otimização próxima entre modelo e harness para Claude; Hooks, Skills, Worktrees, rewind e Agent Teams refinados; Agent SDK oficial TS/Python; forte integração IDE/CI |
| **Contras** | Ecossistema ainda pequeno no 1.0; Runtime/Server/CLI exigem Bun (sem alvo de servidor Node.js ainda); catálogo de Providers menor que o OpenCode (9 oficiais e 50 modelos contra 75+); a TUI é funcional, não a mais refinada | Sem subagentes nem modo Plan integrados; sem portões de permissão ou sandbox por padrão (exige extensões); armazenamento JSONL local em vez de backend multi-cliente; sem UI de chat web incorporável | Monorepo de produto completo em vez de uma biblioteca leve de chat incorporável; versões maiores podem quebrar a API do servidor (ex.: migração 2.0); composição menos flexível que os Ports do Nexum | Código fechado e preso aos modelos Anthropic; sem endpoints OpenAI compatíveis ou modelos locais arbitrários; exige plano pago ou orçamento de API; o runtime não é um protocolo aberto e neutro |
| **Melhor para** | Construir seus próprios produtos Agent Web, Desktop ou internos com UI de chat incorporável, protocolo versionado, DB trocável e recuperação durável | Desenvolvedores que querem um harness de terminal mínimo e personalizável em TypeScript com mínimo overhead de prompt | Coding diário em terminal, IDE ou Desktop com um Agent open source maduro e independente de modelo | Equipes comprometidas com Anthropic Claude que querem o Agent empresarial mais refinado pronto para uso |

## Por que o nome Nexum?

`Nexum` significa “conexão” ou “vínculo”. O Runtime conecta a semântica do Agent, as capacidades do ambiente, os protocolos e as Surface de interação. O nome permanece simplesmente Nexum porque o projeto trata de compor e reutilizar essas partes, não de uma UI ou tipo específico de Agent.

## Início rápido

Instale o pacote publicado com `npm install nexum-ai`, componha um Runtime ou incorpore `ChatSurface` na sua aplicação. Para instalação, configuração de modelos, permissões, prompts, subagentes e exemplos de composição, consulte o **[Guia de início rápido](QUICKSTART.md)**.

### Criar uma Session com Goal Mode

Passe `goalMode: true` ao criar uma Session para ativar o Goal mode imediatamente;
se o campo for omitido, o valor padrão será `false`:

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode é execução supervisionada, não uma promessa de confiar na próxima resposta do modelo. Para um Goal persistente, `successCriteria` explícitos, critérios de aceite de orquestração estruturada ou trabalho filho pendente, o Runtime cria na admissão um único `GoalRun` durável e o reutiliza (congela `objective` e `criteria[]` e só aceita `evidence[]` estruturada do limite de verificação). `session.completed` só é permitido com verificação aprovada, evidência não vazia e todos os critérios congelados satisfeitos; trabalho incompleto ou recuperável retoma o mesmo GoalRun, falta repetida de progresso vira `needs_attention` e cancelamento ou falha irrecuperável interrompem a continuação automática.

Perguntas comuns sem um Goal durável terminam ao serem respondidas e não entram no loop de auto-continuação. O Workbench padrão também não executa mais uma chamada implícita a um modelo de classificação de intenção antes de prompts normais: a entrada vai direto ao modelo principal (o plugin requirement-orchestration continua disponível para ativação explícita). No Goal mode, escolhas inferíveis usam padrões razoáveis, Questions estruturadas são respondidas automaticamente e uma confirmação de plano como “posso começar?” é tratada como execução já autorizada e avança direto para o primeiro passo. Efeitos externos irreversíveis, limites de segurança explícitos ou regras de negócio não inferíveis ainda podem pausar para esperar o usuário; os limites rígidos de OS/Host/Sandbox continuam valendo.

Eventos terminais informam por `continuationAvailable` (`run.failed`, `session.failed`, `run.settled`) se existe contexto seguro para retomar. A ChatSurface separa espera de entrada do usuário, espera de permissão, recuperação, falha recuperável, falha não recuperável e os motivos de supervisão de Goal, e congela os cronômetros de tarefa quando o run chega a um estado terminal do qual não pode continuar.

## Qual problema o Nexum resolve?

Uma aplicação de Agent normalmente contém preocupações que mudam em velocidades diferentes:

- semântica do runtime, como coding loops, Sessions, compactação de contexto, permissões e Skills;
- capacidades do ambiente, como modelos, arquivos, Shell, bancos de dados, eventos e MCP;
- limites de transporte, como HTTP, SSE e chamadas em processo;
- Surface de apresentação, como Web, Desktop, TUI, CLI ou um sistema empresarial.

Nexum mantém essas preocupações independentes, compreensíveis e substituíveis. Core possui a semântica, Persistence e Integrations oferecem capacidades do ambiente, Application compõe o runtime, Protocol/Client/Server expõem uma fronteira e Surface renderiza o estado.

### Erros tipados, progresso de tarefas e permissões

- **Contrato de erro tipado** — Core exporta `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` e os conjuntos `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` (como `NEXUM_MODEL_NETWORK_ERROR` e o fallback `NEXUM_INTERNAL_ERROR`). Eventos terminais levam `error` junto a `failureCode`, e respostas HTTP de erro podem incluir `error` junto a `errorCode`, `message` e `traceId`. `NexumClientError.error` expõe diagnóstico seguro, `retryable`, `recoverable` e `recoveryAction` sem credenciais, prompts ou stacks.
- **Resultado de Goal e continuação** — `session.recovery.pending` usa `recovery: "goal_supervisor"` para continuação supervisionada; apenas `session.completed` com `data.goalVerified === true` indica objetivo verificado. `run.failed`, `session.failed` e `run.settled` trazem `continuationAvailable` para indicar retomada segura. Prompts comuns do Workbench padrão não fazem mais chamada implícita a modelo de classificação de intenção.
- **Painel de progresso de tarefas** — `orchestration.task.updated` carrega `{ planID, task, progress }`. ChatSurface renderiza barra recolhível e status, dependências, atividade e falhas por tarefa, usando progresso de subagentes diretos quando não há plano de orquestração. Snapshots antigos não sobrescrevem estados mais novos nem reativam tarefas terminais.
- **Regra de acesso total** — uma regra global explícita `{ action: "*", resource: "*", effect: "allow" }` permite ferramentas perigosas sem cair em `ask`, enquanto `deny` explícito continua prioritário. Fronteiras rígidas de OS, Host e Sandbox permanecem.

## O que o Nexum pode fazer?

- coding loops em streaming, tool calls, resultados, continuação e estados terminais;
- criação, recuperação, atualização, cancelamento, continuação e limites de concorrência de Sessions;
- admissão durável de prompts por uma fila recuperável de Session;
- capacidades de arquivo, Shell, workspace e Host com verificações de permissão;
- Questions estruturadas, solicitações de Permission, pausas seguras e retomada;
- contexto de projeto, histórico de mensagens, orçamentos de contexto, compaction e recovery;
- descoberta, registro, validação, invocação e eventos de atualização de Skills;
- modelos compatíveis com OpenAI, configuração, sondagem de capacidades e catálogos de Providers;
- registro, descoberta, chamadas e ciclo OAuth de MCP Servers;
- Browser Runtime opcional com modos `normalized`/`passthrough`, quatro adaptadores escolhidos pelo host, diagnóstico/requisições limitados e login por `credentialRef`, além de `browser_inspect_batch` adaptativo;
- Ports substituíveis de Memory, Persistence, Event e Protocol;
- envelopes JSON, capabilities, eventos ordenados, entrega SSE, erros estáveis e recuperação após reinício.

Essas capacidades atendem coding Agents, assistentes internos, workbenches de automação, tarefas de longa duração, Agents de terminal e componentes de chat incorporáveis.

## Como os módulos são divididos

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · enterprise app   │
│ layout, interação e projeção de estado                       │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: Protocol · Client · Server              │
│ contratos versionados, envelopes, erros, eventos e HTTP/SSE   │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime Composer, Skill, Tool e Question         │
│ orchestration                                                 │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: runtime semantics       │  │ Environment: Persistence     │
│ Loop · Session · Permission   │  │ · Integrations               │
│ Context · Skill · Memory      │  │ File/Memory/SQLite/Model/Host│
└──────────────────────────────┘  └─────────────────────────────┘
```

A regra central de dependências é: Core não importa pacotes de implementação; Persistence e Integrations implementam Ports; Application faz a composição; Client não depende de Core ou Server; e Surface não duplica o Agent loop. Veja os detalhes em [limites dos módulos](docs/architecture/module-boundaries.md).

## Links diretos de documentação

Acesse diretamente o guia ou referência de que precisa, ou comece pelo [Centro de documentação](docs/README.pt-BR.md) para um caminho guiado.

| Categoria | Links diretos |
| --- | --- |
| **Primeiros passos** | [Guia de início rápido (EN)](QUICKSTART.md) · [Exemplos de composição](docs/examples/README.zh-CN.md) · [Tutorial de chat full-stack](docs/examples/full-stack-chat.zh-CN.md) |
| **Modelos e ferramentas** | [Modelos e runtime](docs/capabilities/model-runtime.pt-BR.md) · [Adaptadores e limites de tokens](docs/capabilities/model-adapters.pt-BR.md) · [Funções JS locais](docs/capabilities/local-functions.pt-BR.md) · [Integrações externas](docs/capabilities/integrations.pt-BR.md) · [Browser Runtime](docs/capabilities/browser.pt-BR.md) |
| **Capacidades do Agent** | [Session](docs/capabilities/session.zh-CN.md) · [Eventos, SSE e progresso de tarefas](docs/capabilities/events.pt-BR.md) · [Contexto e histórico](docs/capabilities/context-and-history.zh-CN.md) · [Skills](docs/capabilities/skills.zh-CN.md) · [Ciclo de vida MCP](docs/capabilities/mcp.zh-CN.md) |
| **Extensibilidade e Web** | [Guia de integração de Plugins](docs/capabilities/plugin-integration.zh-CN.md) · [Referência de Plugins (EN)](docs/capabilities/plugins.md) · [Busca Web opcional (EN)](QUICKSTART.md#optional-web-access) |
| **UI e interação** | [Protocolo de interação UI](docs/ui/interaction-protocol.zh-CN.md) · [Permission](docs/ui/permission.zh-CN.md) · [Question](docs/ui/question.zh-CN.md) · [Estados e confiabilidade da UI](docs/ui/states.zh-CN.md) · [Estilos e temas](docs/ui/theming.zh-CN.md) |
| **Pacotes e referência de API** | [Índice de API dos módulos](docs/modules/README.zh-CN.md) · [Core](docs/modules/nexum-core.zh-CN.md) · [Application](docs/modules/nexum-application.zh-CN.md) · [Chat Surface](docs/modules/nexum-chat-surface.zh-CN.md) · [Guia da Runtime API](apis/README.pt-BR.md) ([contrato completo](apis/nexum.md)) |
| **Arquitetura** | [Limites de módulos](docs/architecture/module-boundaries.zh-CN.md) · [Fluxo do runtime](docs/architecture/runtime-flow.zh-CN.md) |

Os documentos de capacidades têm espelhos em chinês simplificado ou inglês; use o link de idioma no topo de cada página para alternar.

### Assinatura de eventos, reconexão e painéis de progresso

Todo o conteúdo de eventos foi consolidado em uma única página: [Eventos, SSE e progresso de tarefas](docs/capabilities/events.pt-BR.md):

- **Como assinar e reconectar**: [Assinatura rápida e cursores](docs/capabilities/events.pt-BR.md#2-quick-subscription) (Client `session.events()` e `curl -N`), além das regras de recuperação com `state.lastSequence`, `Last-Event-ID`, `onGap` e `410`.
- **Eventos e campos de progresso**: catálogo completo (seção 4) e campos principais (seção 5), incluindo `session.started`, `run.started`, `tool.started` / `tool.completed` e `session.recovery.pending`.
- **Combinar snapshots de Goal / Orchestration / task**: `orchestration.plan.accepted` / `worker_done` / `plan.completed` pertencem ao **Execution Journal** (leitura via HTTP, seção 6) e não ao SSE. O progresso agregado vem de `state.orchestrations.verifiedTasks / totalTasks` e os detalhes por filho de `subagent.list` (seção 7).
- **Exemplo completo executável**: veja o [exemplo completo do painel de progresso](docs/capabilities/events.pt-BR.md#9-complete-task-progress-panel-example).

## Validação de estabilidade de tarefas longas (meta de 12 horas)

Em 2026-12-16, realizamos uma validação de estabilidade de tarefas longas com
meta de 12 horas para um cenário de entrega empresarial do WorkOS em uma única
Session persistente, com Goal Mode ativado e o documento de requisitos anexado.
**Em 12 horas foram atendidas 588.425 requisições com zero erros 5xx no servidor
e pico de 377 RPS; as três classes de falha injetadas (pausa do PostgreSQL,
encerramento de conexão e encerramento forçado do processo) se autorrecuperaram
em segundos, com o estado de saúde estável o tempo todo.**

> **Resumo**: uma única Session persistente sustentou uma carga mista de tarefas
> longas com 40–50 clientes concorrentes por 12 horas, completou 27 rodadas
> automáticas (5 projetos × 20 tarefas cada) com todas as verificações aprovadas
> e resistiu a três falhas injetadas sem impacto visível ao usuário.

| Dimensão | Métrica | Valor observado | Observações |
| --- | --- | ---: | --- |
| Erros do serviço | Respostas 5xx | **0** | Zero erros de servidor em 588.425 requisições em 12 horas |
| Volume | Requisições observadas | **588.425** | Total do sampler |
| Vazão | RPS | **Pico 377** | Medido sob carga mista de 40–50 clientes concorrentes |
| Concorrência | Clientes simultâneos | **40–50** | Carga mista de tarefas longas |
| Recuperação | Pausa do PostgreSQL | **8,1–12,1 s** | O estado de saúde foi recuperado |
| Recuperação | Encerramento de conexão | **Cerca de 3 s** | A espera do pool voltou a 0 |
| Recuperação | Encerramento forçado / reinício gradual | **4,2–4,3 s** | O health permaneceu correto |
| Continuidade da Session | Session persistente | **1 Session** | A reconexão do Runtime e a compactação recuperaram objetivo, fatos e métricas |
| Ciclos longos | Ciclos concluídos | **11** | 8 tarefas por ciclo; fluxo de estados 8/8 |
| Execução em lote | Rodadas automáticas | **r1–r27 concluídas; r28 iniciada** | 5 projetos × 20 tarefas por rodada; estado 100/100, 100 comentários, 40 tags, 10 marcos, 100 aprovações, 0 invariantes |
| Estado de execução | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | Instantâneo de observação |
| Erros contados | Total / classe | **5.230 / todos 4xx** | 0 erros 5xx do serviço |
| Infraestrutura | PostgreSQL | 16, Docker, porta 35432 | `shared_buffers=128MB` |
| Pilha de execução | API / worker / host | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / macOS de 10 núcleos | Tomcat 200 threads; HikariCP 20 conexões |
| Recursos | Banco / exportações / espaço livre | 1,1 GB / 17 GB / 135 GB | Instantâneo de observação |
| Verificação | Testes automatizados | 44/44 aprovados | Inclui a correção de restore |
| Acompanhamento | Contagem de notificações | Esperado +2, observado +1 | Semântica do evento pendente |

## Estado do projeto

O Nexum inclui atualmente camadas componíveis de Core, Persistence, Integrations, Application, Protocol, Server, Client e Surface. Há implementações ou entradas de verificação para Persistence em arquivo e SQLite, HTTP/SSE, CLI, permissões, Questions, Skills, MCP e recuperação de execução. O projeto continua evoluindo por meio de Ports substituíveis e protocolos versionados.

## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.

## Módulos Function Calling

Instale um único pacote público e importe as ferramentas protocol-first por `nexum-ai/function-calling` e pelos subpaths `/csv`, `/attachment`, `/workspace`, `/git`, `/browser`, `/web`, `/shell` e `/orchestration`. Os módulos entram no build, mas não são injetados automaticamente no Agent: registre explicitamente cada Tool ou Group para a Session desejada. CSV oferece operações estruturadas e limitadas (`inspect`, `sample`, `query`, `aggregate`) sem SQL arbitrário; Groups de escrita e execução exigem capabilities explícitas.
## Licença

MIT
