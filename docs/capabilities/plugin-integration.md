# Plugin Integration Guide

[English](plugin-integration.md) · [简体中文](plugin-integration.zh-CN.md) · [日本語](plugin-integration.ja-JP.md) · [한국어](plugin-integration.ko-KR.md) · [Español](plugin-integration.es.md) · [Português (Brasil)](plugin-integration.pt-BR.md) · [繁體中文](plugin-integration.zh-TW.md)

For a complete custom Plugin tutorial, including Node/TypeScript, Java service
bridges, and frontend control-plane integration, see
[`plugin-custom-development.md`](plugin-custom-development.md). This document
focuses on the runtime contracts for Hooks and Loop Hooks.

This guide is for products that want to add their own Plugin or consume
Runtime events through a Plugin Hook. It explains the smallest integration
boundary. Nexum provides the lifecycle, Session scope, event envelope, and
failure isolation; the product owns business meaning and storage.

## What is a Plugin?

A Plugin is a product-owned extension package. One Plugin can declare several
capabilities, including:

- Skill: instructions and tool requirements for the Agent;
- Function: a callable tool exposed after the Plugin is active;
- Workflow: a product-defined workflow description;
- Hook: an observer of Runtime events.

Users activate the Plugin as a whole, for example `@crm`. Internal exports are
not separate activation targets.

## What is a Hook?

A Hook is an observational extension. It receives events that have already
happened in a Session. It must not change the event, model decision, or primary
Agent result.

The current Hook contract is `nexum.plugin-hook.v1` and is Session-scoped. A
Hook is a good boundary for product-owned concerns such as usage reporting,
tenant/project aggregation, billing, audit, analytics, or forwarding events to
another system.

> To subscribe to SSE from an external client (browser, CLI, or another service), recover after disconnects, or build a task progress panel, read [Events, SSE, and Task Progress](events.md). Hooks run inside the Server process for metering, audit, and forwarding; they do not provide SSE cursors or replay.

## What is a Loop Hook?

A Loop Hook is different from the event Hook above. It runs at a controlled
boundary of the active Coding Loop and may return non-persistent runtime
context for the next model or tool step. This is the extension point for a
product-owned analysis capability such as classifying a complex request,
adding decomposition guidance, or applying a policy hint. The Plugin does not
create a child Agent or take ownership of the main loop; the host remains the
only component that decides how the loop proceeds.

The host exposes a constrained, no-tool model port to a mounted Loop Hook:

```ts
const analysis = await context.services.model.complete({
  purpose: "task-analysis",
  messages: [
    { role: "system", content: "分析任务并给出结构化建议" },
    { role: "user", content: input.text ?? "" },
  ],
  signal: input.signal,
})

return {
  runtimeMessages: [{
    role: "system",
    content: `任务分析结果：${analysis.text}`,
  }],
}
```

The available phases are `prompt.received`, `prompt.prepared`, `before.model`,
`after.model`, `before.tool`, `after.tool`, `before.compaction`,
`before.continue`, and `before.terminal`. A Loop Hook can observe the current
snapshot and return `runtimeMessages`, a replacement `modelPrompt`, or a
replacement `toolRequest`. Runtime messages are injected for the current run
only and are never written into canonical Session history.

Declare the capability with a `loop-hook` export. The host may configure this
Plugin as an automatic Loop entry; automatic activation is still Session
scoped and is only trusted for the explicitly configured Plugin IDs.

```json
{
  "id": "task-orchestrator",
  "kind": "loop-hook",
  "description": "Analyzes complex tasks before the main model call"
}
```

Loop Hook failures are fail-open: the host records Plugin Runtime diagnostics
and continues the primary run without that Hook's patch. The Plugin model port
is intentionally narrower than the host model port: it cannot register tools,
execute tools, or directly mutate Session history.

Nexum does not define business dimensions and does not calculate, aggregate,
price, or persist token usage. The product's Plugin decides what the event
data means and where it is stored.

## Quick start

The integration has four steps:

1. Declare a Hook export in the Plugin manifest.
2. Return a Hook from the Plugin entrypoint's `mount` function.
3. Create the Session with one JSON-compatible `extensionContext` object.
4. Consume the event and apply product-specific logic in `handle`.

### 1. Declare the Hook in the manifest

```json
{
  "id": "usage",
  "version": "1.0.0",
  "description": "Product usage events",
  "routing": {
    "intents": [],
    "examples": [],
    "keywords": []
  },
  "exports": [
    {
      "id": "usage.events",
      "kind": "hook",
      "description": "Receives Runtime events",
      "protocol": "nexum.plugin-hook.v1",
      "scope": "session",
      "events": ["run.completed"]
    }
  ],
  "permissions": [],
  "entry": "./index.ts"
}
```

The manifest is the discovery and validation contract. It describes which
events the Plugin subscribes to; it does not execute the entrypoint.

### 2. Implement the entrypoint

The entrypoint returns a `mount` result. The Hook `id` and event names should
match the manifest declaration.

```ts
export default {
  async mount() {
    return {
      capabilities: ["usage.events"],
      hooks: [
        {
          id: "usage.events",
          events: ["run.completed"],
          async handle(event) {
            await productMeter.record({
              sessionID: event.sessionID,
              context: event.extensionContext,
              data: event.data,
            })
          },
        },
      ],
      async unmount() {},
    }
  },
}
```

`mount` is called only after the Plugin is activated for a Session. The
returned `unmount` function is called when the Plugin leaves that Session.

### 3. Attach Session context

The host may attach one JSON-compatible object when it creates a Session:

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  extensionContext: {
    tenant: { key: "tenant-a" },
    user: { key: "user-42" },
    project: { key: "project-a" },
    product: "craft",
  },
})
```

Nexum forwards this object unchanged to matching Hook events. Nexum does not
rename fields, select a fixed tenant/user/project shape, or interpret business
dimensions. The object should be JSON-compatible and should not contain secrets
that the Plugin is not allowed to receive.

### 4. Consume the event

Each Hook event uses the versioned envelope below:

```ts
interface NexumPluginHookEvent {
  protocol: "nexum.plugin-hook.v1"
  eventID: string
  eventType: string
  occurredAt: string
  sessionID: string
  runID?: string
  requestId?: string
  traceId?: string
  workflowId?: string
  extensionContext: Record<string, unknown>
  data?: Record<string, unknown>
}
```

For a usage integration, `data` may contain Provider-reported usage when the
Provider supplies it. The Plugin may record, aggregate, price, or export that
data. If usage is absent, the Plugin must decide whether to mark it unavailable
or skip the record; Nexum does not estimate a token value.

## Activation and scope

Plugin activation is Session-scoped:

```text
registered → activate → active → deactivate
                         └→ failed
```

The same Plugin can be active in one Session and inactive in another. The Hook
receives events only for the Session in which it is mounted. Activation still
passes through the existing Permission boundary. If activation is denied, the
entrypoint is not executed.

## Failure behavior

Hook execution is isolated from the primary Agent run:

- a Hook failure is recorded as Plugin Runtime diagnostics;
- the Session or Run keeps its existing result;
- one failing Hook does not make another Hook or the Agent run fail;
- Hook handlers should make their own downstream writes idempotent when events
  may be retried or delivered again by the product integration.

## Responsibility boundary

| Concern | Nexum | Product Plugin |
| --- | --- | --- |
| Discover and validate Hook declarations | Yes | No |
| Activate and unmount a Plugin per Session | Yes | No |
| Build the versioned event envelope | Yes | No |
| Forward `extensionContext` unchanged | Yes | No |
| Define tenant, user, project, or billing meaning | No | Yes |
| Calculate or aggregate tokens | No | Yes |
| Persist usage or send it to another system | No | Yes |
| Decide how to handle missing usage | No | Yes |

## Integration checklist

Before shipping a Plugin, verify that:

- the manifest uses `protocol: "nexum.plugin-hook.v1"`;
- the Hook declares `scope: "session"` and at least one event;
- the entrypoint returns matching `hooks` and `events`;
- the product passes one JSON-compatible `extensionContext` object;
- the Plugin does not assume Nexum understands its business fields;
- usage aggregation and persistence live in the Plugin or product service;
- Hook failures do not block the Agent run;
- downstream writes have a duplicate-event strategy.

For a Loop Hook, also verify that:

- the manifest uses `kind: "loop-hook"`;
- the Plugin only returns context or request patches that belong to the current run;
- analysis calls use `context.services.model.complete` and do not try to invoke tools;
- automatic activation is configured by the host rather than inferred by the Plugin;
- the Plugin tolerates a missing or failed analysis result because the host fails open.

For the full capability and HTTP control-plane reference, see
[`Plugin capabilities`](plugins.md). A runnable example is available in
[`packages/nexum-application/test/fixtures/crm-plugin`](../../packages/nexum-application/test/fixtures/crm-plugin).
