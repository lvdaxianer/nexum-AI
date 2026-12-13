# Nexum integrations

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum integrations is published at `nexum-ai/integrations`. It provides the integrations boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/integrations`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "@nexum/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-integrations.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT
