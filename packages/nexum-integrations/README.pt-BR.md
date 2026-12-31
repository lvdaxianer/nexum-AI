# Nexum integrations — adaptadores de capacidades do ambiente
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve adaptadores de capacidades do ambiente do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

O catálogo de modelos integrado contém 9 adaptadores oficiais e 50 presets para
OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral e Gemini.
Todos reutilizam os contratos neutros de protocolo do Core e exigem que o usuário
forneça a credencial; adaptadores personalizados continuam suportados.
## Parâmetros de capacidade do modelo

Os presets do modelo expõem `contextWindow` (capacidade total de contexto) e
`maxOutputTokens` opcional (saída máxima verificada). Eles são metadados do modelo,
distintos de `maxTokens` do protocolo Messages: seu padrão é `8.192` e ele é
serializado como `max_tokens`. Consulte a [referência de capacidade dos adaptadores](../../docs/capabilities/model-adapters.pt-BR.md).

## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve adaptadores de capacidades do ambiente do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.
## License
MIT

## Novidades da versão 1.4.0

- `nexum-ai/integrations` exporta `createPlaywrightMcpBrowserAdapter` (`playwright-mcp`), `createChromeDevToolsBrowserAdapter` (`chrome-devtools`), `createBrowserUseMcpBrowserAdapter` (`browser-use-mcp`) e `createBrowserbaseBrowserAdapter` (`browserbase`).
- Somente o host escolhe o adaptador, sem troca automática de Provider nem fallback local; adaptadores MCP reutilizam o `McpPort`/MCP Registry existente.
- Os adaptadores de modelo (`chat-completions`, `messages`, `responses`) classificam rede, autenticação, timeout, rate limit e falhas upstream em códigos estáveis com diagnóstico mascarado.

[Browser Runtime](../../docs/capabilities/browser.pt-BR.md)
