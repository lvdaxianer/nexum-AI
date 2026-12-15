# Arquitetura de prompts e matriz de relações do Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)

Este documento independente descreve como o Nexum combina prompts, contexto e Tool Definitions. Ele define a responsabilidade, o escopo, o momento de injeção, a persistência e as regras de composição de cada camada, além do fluxo de delegação de subAgentes orientado pelo modelo.

## Princípios centrais

O Nexum não transforma todas as instruções em um único prompt gigante. Antes de cada chamada ao modelo, o Runtime combina fontes independentes:

```text
contexto do produto
  + política de role padrão
  + role global personalizado
  + prompt da Session
  + política de idioma
  + política do Agent mode
  + instruções de Skills ativadas
  + contexto do projeto
  + histórico canônico e entrada atual
  + Tool Definitions
  = uma solicitação ao modelo
```

- A role padrão é a base do Runtime e nunca é removida por uma role personalizada.
- A role global personalizada é adicionada. Ela serve para papel do produto, tom, idioma e convenções da equipe.
- O prompt da Session afeta apenas uma Session e define o limite e o formato da tarefa atual.
- O modelo entende a complexidade e decide delegar; o Runtime garante a política, a disponibilidade de `subagent` / `subagent_fork`, a execução, as permissões e a recuperação.
- Tool Definitions não são system prompts, mas fazem parte da solicitação e definem as ações disponíveis ao modelo.

## Matriz de relações

| Camada | Fonte | Responsabilidade | Escopo | Injeção | Persistência | Regra de substituição | source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Contexto do produto | `packages/nexum-core/src/prompts/product-context.txt` | Limites do produto e semântica do Runtime | Todos os Runtime / Sessions | Cada solicitação | Não | Camada base | `runtime:product-context` |
| Role padrão | `packages/nexum-core/src/prompts/default-role.txt` | Papel, decomposição, complexidade, subAgentes e verificação | Todos os Runtime / Sessions | Cada solicitação | Não | Não é removida pela role personalizada | `runtime:default-role` |
| Role global personalizada | `rolePrompt.update({ prompt })` | Papel comum, tom, idioma e convenções | Todas as Sessions de um Runtime | Cada solicitação | Role Prompt Store | É adicionada à role padrão | `runtime:custom-role` |
| Prompt da Session | `sessionPrompt` / `session.update` | Escopo, restrições e formato atuais | Uma Session | Cada solicitação da Session | Metadados da Session | É adicionado às políticas do Runtime | `session:prompt` |
| Política de idioma | `language-*.txt` | Idioma da saída e do raciocínio | Uma Session | Cada solicitação | locale/profile é salvo; texto é temporário | Escolhida pelo locale | `runtime:language-profile` |
| Agent mode | `agent-mode-plan.txt` | Restrições e arquivo do modo Plan | Execução atual | Apenas no Plan | mode é salvo; texto é temporário | Apenas quando ativo | `runtime:agent-mode` |
| Instruções de Skill | `SKILL.md` da Skill | Fluxo especializado e limites | Skills ativadas pelo Prompt | Após resolver Skills | Registro pode persistir; texto normalmente não | Exige ativação e permissão | `skill:<skill-id>` |
| Contexto do projeto | Project Context Port | Fatos, regras e referências do repositório | Projeto e Session atuais | Conforme necessário | Não por padrão | Controlado pelas fontes | ID da fonte |
| Histórico canônico | Message Store | Mensagens anteriores e fatos duráveis | Uma Session | Cada solicitação | Sim | Não é substituído por prompts temporários | source da mensagem |
| Entrada atual | `prompt({ text })` | Tarefa deste Prompt | Um Prompt | Após admission | Sim | Não se aplica | mensagem do usuário |
| Prompts dinâmicos | limites, continuação, anexos e compaction | Estado de execução e recuperação | Step / run atual | Somente quando necessário | Apenas summaries duráveis | Decidido pelo estado do Runtime | ID do Runtime |
| Tool Definition | registros Local / Skill / MCP / Plugin | Ações, argumentos e limites | Session / solicitação atual | Antes de cada step | Não | Ferramentas de orquestração não são removidas | nome da tool |

## Ordem lógica de composição

```text
1. runtime:product-context
2. runtime:default-role
3. runtime:custom-role       (quando configurada)
4. session:prompt             (quando configurada)
5. runtime:language-profile
6. runtime:agent-mode         (somente Plan)
7. skill:<skill-id>           (somente ativadas)
8. contexto do projeto
9. histórico canônico + entrada atual

Tool Definitions são enviadas separadamente:
read / write / edit / shell / Skill / MCP / Plugin / subagent / subagent_fork
```

## Fluxo de subAgente orientado pelo modelo

```text
tarefa complexa
  -> Runtime injeta a política padrão
  -> o modelo entende complexidade e limites independentes
  -> chama subagent / subagent_fork
  -> validação da Tool e das permissões
  -> criação de uma child Session independente
  -> execução e resultado do filho
  -> o modelo pai compara, verifica e integra
```

Isso não é correspondência de palavras-chave. É Tool Calling orientado pelo modelo. O Runtime mantém a política padrão, preserva ferramentas de orquestração em catálogos explícitos e controla permissões, cancelamento, recuperação e settlement das Sessions filhas.

## Onde colocar cada requisito

| Requisito | Camada recomendada | Exemplo |
| --- | --- | --- |
| Princípios para todas as tarefas | Role padrão / Runtime policy | Dividir trabalho complexo e verificar resultados |
| Hábitos da equipe | Role global personalizada | Responder em português |
| Limite da tarefa atual | Prompt da Session | Alterar apenas o core |
| Procedimento especializado | Skill | Revisão de migração |
| Fatos e regras do repositório | Contexto do projeto | `AGENTS.md` |
| Objetivo atual | Prompt do usuário | Implementar login |
| Capacidades executáveis | Tool / Plugin / MCP | Arquivos, Shell, subAgentes |

## Checklist de depuração

Se o modelo não chamar um subAgente, verifique:

1. se a capability `subagent` está habilitada;
2. se a solicitação contém `runtime:default-role`;
3. se a role padrão contém regras de complexidade e delegação;
4. se o catálogo contém `subagent` ou `subagent_fork`;
5. se o modelo selecionado suporta Tool Calling;
6. se permissões, concorrência, profundidade, timeout ou estado da Session pai rejeitaram a chamada.

## Referências de implementação

- [Role padrão](../../packages/nexum-core/src/prompts/default-role.txt)
- [Coding Loop](../../packages/nexum-core/src/index.ts)
- [Local Tools](../../packages/nexum-application/src/local-tools.ts)
- [Catálogo de Tools da Session](../../packages/nexum-application/src/session-tool-runtime.ts)
