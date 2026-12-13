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

![Workbench do Nexum: resposta em streaming e chamadas de ferramentas](docs/assets/readme/en-streaming.png)

## Destaques

![Subagentes no Nexum: o Agent principal delega revisão de código e testes smoke a duas Sessions filhas em paralelo](docs/assets/readme/subagent-demo.gif)

Uma gravação mostra toda a história: o Agent principal raciocina, delega dois trabalhos independentes a Sessions filhas, acompanha seus estados ao vivo e coleta os resultados finais. Tudo é renderizado pela ChatSurface incorporável. [Versão MP4](docs/assets/readme/subagent-demo.mp4).

- **Componível por design** — cinco camadas (Core, Persistence, Integrations, Application e Protocol/Surface), cada uma atrás de um Port substituível; troque o modelo, armazenamento, transporte ou UI sem tocar na semântica do runtime. Veja [como os módulos são divididos](#como-os-módulos-são-divididos).
- **Subagentes em paralelo** — o Agent principal delega trabalhos independentes a Sessions filhas usando `subagent`, `subagent_fork` e `subagent_collect`; a ChatSurface mostra estados ao vivo, transcrições somente leitura e resultados coletados. Veja [Usar subagentes](QUICKSTART.md#use-subagents).
- **Sessions que sobrevivem a reinicializações** — um inbox durável e um log de eventos ordenado com cursores SSE permitem retomar a partir de `lastSequence` após uma falha, desconexão ou deploy.
- **Permissões impostas pelo Core** — chamadas de ferramentas perigosas são pausadas para aprovação por meio de um protocolo estruturado, em vez de depender do prompt.
- **Tools e Skills sob demanda** — catálogos de ferramentas por Session; MCP, HTTP e funções JavaScript locais compartilham o contrato `NexumToolBinding`.
- **Liberdade de modelo** — atualize o registro de modelos do runtime por HTTP e use uma análise multimodal em duas etapas para imagens e documentos.
- **Um pacote, todas as Surface** — instale `npm install nexum-ai`, incorpore `ChatSurface` na sua aplicação ou publique CLI, TUI e HTTP/SSE a partir do mesmo Runtime.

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

- Skills declaram as ferramentas necessárias no frontmatter; os Providers do Host permanecem sob demanda até que uma Session resolva seu catálogo.
- O modelo vê apenas as ferramentas relevantes para a Session atual, e alterações de Skill são aplicadas na próxima solicitação ao modelo.
- MCP, HTTP e funções JavaScript locais compartilham um contrato `NexumToolBinding` e os mesmos limites de permissão, timeout e cancelamento.

![Registro de Skills validadas](docs/assets/readme/en-skills.png)

### Liberdade de modelo

- Registro de modelos do runtime: atualize modelos por HTTP, consulte capacidades e use códigos de erro estáveis com retry e backoff configuráveis.
- Pipeline multimodal em duas etapas: um vision model analisa imagens antes que o task model receba o prompt; DOCX, PDF, CSV e XLSX são analisados localmente.
- O role prompt global e o prompt por Session permanecem separados e componíveis.

![Configuração de modelos do runtime com parser multimodal](docs/assets/readme/en-model.png)

### Um pacote, todas as Surface

- Execute `npm install nexum-ai` uma vez e importe apenas o necessário por subpaths ESM tipados.
- O componente `ChatSurface` incorporável é responsivo ao contêiner, oferece temas claro/escuro e sobrescritas de variáveis CSS, não exige um layout fixo de página e inclui um checkbox opcional de Goal mode por Session. O Goal mode aprova automaticamente permissões ask-only, mantendo denies explícitos e verificações de segurança Host/Sandbox.
- CLI, TUI e um Server HTTP/SSE saem do mesmo Runtime.

## Nexum versus Pi, OpenCode e Claude Code

Pi, OpenCode e Claude Code são coding Agents terminal-first que você instala e usa prontos. Nexum é um **Agent Runtime incorporável e protocol-first** para equipes que constroem seus próprios produtos de Agent, além de oferecer CLI, TUI e ChatSurface no mesmo Runtime.

| Dimensão | Nexum | Pi | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| Foco principal | Runtime independente de UI + UI incorporável | Agent harness mínimo e extensível | Coding Agent open source completo | Coding Agent comercial refinado |
| Modelos | Endpoints compatíveis com OpenAI; registro HTTP | Muitos Providers | Muitos Providers via Models.dev | Anthropic Claude |
| Surface | HTTP/SSE, `ChatSurface`, CLI/TUI | TUI, RPC, Node SDK | TUI, Web/Desktop, IDE/ACP | CLI, IDE, headless, SDK |
| Tools, MCP e Skills | Catálogos lazy por Session; MCP + OAuth | Ferramentas básicas e extensões | Conjunto completo, MCP, Skills | Tools, MCP, Skills, Hooks, Plugins |
| Permissões e recuperação | Aprovação no Core; inbox durável e eventos | Depende de extensões | Regras de permissão e snapshots | Permissões granulares, Hooks, Worktrees, rewind |
| Melhor para | Produtos Agent próprios Web, Desktop ou internos | Harness de terminal mínimo | Coding diário em terminal, IDE ou Desktop | Equipes focadas em Claude |

## Por que o nome Nexum?

`Nexum` significa “conexão” ou “vínculo”. O Runtime conecta a semântica do Agent, as capacidades do ambiente, os protocolos e as Surface de interação. O nome permanece simplesmente Nexum porque o projeto trata de compor e reutilizar essas partes, não de uma UI ou tipo específico de Agent.

## Início rápido

Instale o pacote publicado com `npm install nexum-ai`, componha um Runtime ou incorpore `ChatSurface` na sua aplicação. Para instalação, configuração de modelos, permissões, prompts, subagentes e exemplos de composição, consulte o **[Guia de início rápido](QUICKSTART.md)**.

## Qual problema o Nexum resolve?

Uma aplicação de Agent normalmente contém preocupações que mudam em velocidades diferentes:

- semântica do runtime, como coding loops, Sessions, compactação de contexto, permissões e Skills;
- capacidades do ambiente, como modelos, arquivos, Shell, bancos de dados, eventos e MCP;
- limites de transporte, como HTTP, SSE e chamadas em processo;
- Surface de apresentação, como Web, Desktop, TUI, CLI ou um sistema empresarial.

Nexum mantém essas preocupações independentes, compreensíveis e substituíveis. Core possui a semântica, Persistence e Integrations oferecem capacidades do ambiente, Application compõe o runtime, Protocol/Client/Server expõem uma fronteira e Surface renderiza o estado.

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

## Documentação

Comece pelo [Centro de documentação do Nexum](docs/README.md).

- [Exemplos de composição](docs/examples/README.md)
- [Capacidades](docs/capabilities/session.md)
- [Índice de API dos módulos](docs/modules/README.md)
- [Referência da API do Runtime](apis/nexum.md)
- [Protocolos de interação da UI](docs/ui/interaction-protocol.md)
- [Arquitetura](docs/architecture/module-boundaries.md)

Todas as páginas públicas de uso têm um espelho em chinês. Use o link de idioma no topo de cada página para alternar; as versões mantêm as mesmas seções, exemplos, nomes de módulos e referências de API.

## Estado do projeto

O Nexum inclui atualmente camadas componíveis de Core, Persistence, Integrations, Application, Protocol, Server, Client e Surface. Há implementações ou entradas de verificação para Persistence em arquivo e SQLite, HTTP/SSE, CLI, permissões, Questions, Skills, MCP e recuperação de execução. O projeto continua evoluindo por meio de Ports substituíveis e protocolos versionados.

## Licença

MIT
