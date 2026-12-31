# Nexum core — semântica de runtime independente de UI
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve semântica de runtime independente de UI do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve semântica de runtime independente de UI do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-core.md](../../docs/modules/nexum-core.md)
## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.
## License
MIT

## Novidades da versão 1.4.0

- **Erros unificados**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` e as constantes `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` (30 códigos como `NEXUM_MODEL_NETWORK_ERROR` e `NEXUM_INTERNAL_ERROR`). Diagnóstico por lista de permissões, sem credenciais, prompts ou stacks.
- **GoalRun e Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria` e `replayNexumGoalRun` gerenciam fatos duráveis (`goal.started`, `goal.criteria.frozen`, `goal.evidence.recorded`, `goal.decision`). Decisões `continue`, `recover`, `completed`, `blocked`, `cancelled`, `needs_attention` (limite de falta de progresso padrão 3); só conclui com verificação aprovada, evidência não vazia e critérios congelados atendidos.
- **Browser**: `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler` e `NEXUM_BROWSER_BATCH_DEFAULTS`; `browser_inspect_batch` usa lotes limitados (2 itens, 6 s, `maxActionsPerBatch` 8, 1 repetição) e ações com estado continuam em passo único com `observationID`/`revision`.

[Browser Runtime](../../docs/capabilities/browser.pt-BR.md)
