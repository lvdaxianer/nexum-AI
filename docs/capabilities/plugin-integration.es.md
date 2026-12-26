# Plugin Integration Guide

[English](plugin-integration.md) · [简体中文](plugin-integration.zh-CN.md) · [日本語](plugin-integration.ja-JP.md) · [한국어](plugin-integration.ko-KR.md) · [Español](plugin-integration.es.md) · [Português (Brasil)](plugin-integration.pt-BR.md) · [繁體中文](plugin-integration.zh-TW.md)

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

Nexum does not define business dimensions and does not calculate, aggregate,
price, or persist token usage. The product's Plugin decides what the event
data means and where it is stored.

> To subscribe to SSE from an external client (browser, CLI, or another service), recover after disconnects, or build a task progress panel, read [Events, SSE, and Task Progress](events.md). Hooks run inside the Server process for metering, audit, and forwarding; they do not provide SSE cursors or replay.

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

For the full capability and HTTP control-plane reference, see
[`Plugin capabilities`](plugins.md). A runnable example is available in
[`packages/nexum-application/test/fixtures/crm-plugin`](../../packages/nexum-application/test/fixtures/crm-plugin).
