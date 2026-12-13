# Skill Session Tools: declaration to execution

[English](session-tool-runtime.md) · [简体中文](session-tool-runtime.zh-CN.md) · [日本語](session-tool-runtime.ja-JP.md) · [한국어](session-tool-runtime.ko-KR.md) · [Español](session-tool-runtime.es.md) · [Português (Brasil)](session-tool-runtime.pt-BR.md) · [繁體中文](session-tool-runtime.zh-TW.md)

This example answers two boundary questions: a Skill declares which Tools it
needs, while the host registers the Provider that implements them. A Session
restores binding metadata; the current process still injects the executable
Provider after restart.

## Declare Tools in `SKILL.md`

There is no separate `nexum.skill.json`. Put multiple Provider groups in the
Skill frontmatter:

```yaml
---
name: dip-workflow
description: Create and validate DIP
tools:
  - provider: dix
    names:
      - dx_create_dip
      - dx_validate_dip
  - provider: docs-mcp
    names:
      - search_docs
---
```

The Registry validates Provider/name values, duplicates, and array shape, and
includes the declaration in the Skill digest. A Skill cannot carry closures,
HTTP credentials, or MCP connection objects in frontmatter.

## Register a host Provider

The host registers a Provider once when it creates the Runtime. Loading stays
lazy until a Session catalog is resolved. Every implementation returns the
same `NexumToolBinding` contract:

```ts
import type { NexumSkillToolProvider } from "nexum-ai/application"
import { createEmbeddedRuntime } from "nexum-ai/application"

const dixProvider: NexumSkillToolProvider = {
  providerID: "dix",
  load: async ({ names }) => names.map((name) => ({
    definition: {
      name,
      description: name === "dx_create_dip" ? "Create a DIP" : "Validate a DIP",
      parameters: { type: "object", properties: { input: { type: "object" } } },
    },
    execute: async (request) => {
      const output = await executeDix(name, request.input, request.signal)
      return { ok: true, output: JSON.stringify(output) }
    },
  })),
}

const runtime = createEmbeddedRuntime({
  skillToolProviders: [dixProvider],
})
```

`executeDix` belongs to the host. It is never written to Session state or
message history; after a restart the host registers the Provider again.

## MCP and HTTP use the same contract

An MCP Provider can discover definitions from a connected Server and map
`execute` to `mcp.callTool`:

```ts
const docsMcpProvider: NexumSkillToolProvider = {
  providerID: "docs-mcp",
  load: async ({ names, sessionID }) => {
    const available = await mcp.listTools("docs-server")
    return names.flatMap((name) => {
      const tool = available.find((item) => item.name === name)
      if (!tool) return []
      return [{
        definition: { name, description: tool.description ?? name, parameters: tool.inputSchema ?? { type: "object" } },
        execute: (request) => mcp.callTool({ serverID: "docs-server", toolName: name, input: request.input, sessionID }),
      }]
    })
  },
}
```

An HTTP Provider can call a host-approved HTTP client in `execute`. The call
still goes through Nexum Permission, cancellation, timeout, and event
boundaries. Do not put tokens in binding metadata or event payloads.

## Refresh, replay, and Skill changes

Before every model request, Runtime merges:

```text
global Tool Registry + current Session bindings → model.prompt.tools
```

The current binding metadata is stored through
`NexumSessionToolBindingStore`; file, memory, and SQLite are replaceable
adapters. The canonical message history does not store the complete Tool
catalog, while historical Tool calls/results remain in order.

If an old declaration is `A, B, C` and the Skill changes to `A, D`, the next
model request immediately uses `A, D`: `B/C` leave the catalog and `D` triggers
lazy Provider loading. A model request already in progress keeps its catalog;
the change applies at the next request.

See [Skill capability](../capabilities/skills.md), [Application module](../modules/nexum-application.md), and [Persistence adapters](../modules/nexum-persistence.md).
