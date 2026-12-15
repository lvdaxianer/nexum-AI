# Nexum Prompt Architecture and Relationship Matrix

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

This document is the standalone reference for Nexum prompt composition. It explains which prompt sources exist, how they relate, when they are injected, whether they are persisted, and how model-driven subagent delegation works.

## Core model

Nexum does not collapse every instruction into one large prompt. Before each model request, Runtime composes independent sources:

```text
product context
  + built-in default role policy
  + custom global role policy
  + Session prompt
  + language policy
  + Agent mode policy
  + activated Skill instructions
  + project context
  + canonical history and current user input
  + Tool Definitions
  = one model request
```

The key rules are:

- The built-in default role policy is a Runtime baseline and is never removed by a custom role prompt.
- A custom global role prompt is additive. It is suitable for product role, tone, language, and team-wide conventions.
- A Session prompt is local to one Session and describes the current task boundary or delivery format.
- The model understands task complexity and chooses whether to delegate. Runtime guarantees that orchestration policy and `subagent` / `subagent_fork` tools remain available, then owns execution, persistence, permissions, and recovery.
- Tool Definitions are not system prompts, but they are part of the model request and determine which actions the model can take.

## Prompt relationship matrix

| Layer | Source | Responsibility | Scope | Injected | Persisted | Replacement rule | Stable source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Product context | `packages/nexum-core/src/prompts/product-context.txt` | Product boundary and Runtime semantics | All Runtimes and Sessions | Every model request | No | Runtime baseline | `runtime:product-context` |
| Built-in default role | `packages/nexum-core/src/prompts/default-role.txt` | Agent role, task decomposition, complexity detection, subagent collaboration, verification | All Runtimes and Sessions | Every model request | No | Cannot be removed by custom role | `runtime:default-role` |
| Custom global role | `rolePrompt.update({ prompt })` | Team-wide role, tone, language, and conventions | All Sessions in one Runtime | Every model request | Yes, through Role Prompt Store | Appends to the built-in role | `runtime:custom-role` |
| Session prompt | `sessionPrompt` / `session.update` | Current task scope, constraints, and output format | One Session | Every request in that Session | Yes, as Session metadata | Appends to Runtime-level policies | `session:prompt` |
| Language policy | `language-*.txt` | Output and reasoning language | One Session | Every request in that Session | Locale/profile is persisted; text is temporary | Selected by Session locale | `runtime:language-profile` |
| Agent mode | `agent-mode-plan.txt` | Plan-mode restrictions, plan path, and allowed actions | Current run | Plan-mode requests | Mode is persisted; text is temporary | Active only in Plan mode | `runtime:agent-mode` |
| Skill instructions | Skill `SKILL.md` | Domain-specific workflow and boundaries | Skills activated by the current Prompt | After Skill resolution | Skill registration may persist; instruction text normally does not | Injected only after activation and permission | `skill:<skill-id>` |
| Project context | Project Context Port | Repository facts, local rules, and references | Current project and Session | On each request as needed | No by default | Controlled by project sources | Source-specific ID |
| Canonical history | Message Store | Prior user, assistant, tool, and durable system facts | One Session | Every request | Yes | Recovery source, not replaced by temporary prompts | Message source |
| Current user input | `prompt({ text })` | The task requested in this Prompt | One Prompt | Admission and every related step | Yes | Not applicable | User message source |
| Dynamic runtime prompts | `max-steps.txt`, continuation, attachment, compaction | Step limits, truncation, attachment interpretation, and recovery | Current step or run | Only when the condition occurs | Only durable compaction summaries remain | Runtime-state driven | Runtime-specific ID |
| Tool Definition | Local, Skill, MCP, and Plugin registries | Available actions, parameters, and tool boundaries | Session and current model request | Before every model step | No | Explicit catalogs cannot remove built-in orchestration tools | Tool name, e.g. `subagent` |

## Assembly order

For a normal Build-mode request, the logical order is:

```text
1. runtime:product-context
2. runtime:default-role
3. runtime:custom-role                 (when configured)
4. session:prompt                       (when configured)
5. runtime:language-profile
6. runtime:agent-mode                   (Plan mode only)
7. skill:<skill-id>                     (activated Skills only)
8. project context
9. canonical history + current user input

Tool Definitions are passed separately alongside the messages:
read / write / edit / shell / Skill / MCP / Plugin / subagent / subagent_fork
```

Context restoration and compaction may reorder or replace history entries, so this is a responsibility order rather than a promise about every adapter's wire serialization.

## Precedence and composition

### Built-in role plus custom global role

The built-in role is the minimum orchestration policy. A custom role such as:

```text
Always answer in Chinese and report verification results after code changes.
```

produces:

```text
built-in role policy
  + custom global role policy
```

It does not replace the built-in task decomposition and subagent rules.

### Global role plus Session prompt

The global role describes how this Runtime generally behaves. The Session prompt describes the boundary of one task:

```text
global role: use Chinese and test code changes
Session prompt: modify only packages/nexum-core; do not change the protocol
```

The effective request is:

```text
Runtime behavior
  + Session boundary
  + current user objective
```

### Role policy plus Tool Definitions

The role policy tells the model when delegation is appropriate. Tool Definitions tell it how to delegate. Both are required:

| Available input | Result |
| --- | --- |
| Policy without `subagent` | The model may understand delegation but cannot execute it |
| `subagent` without policy | The model has the tool but may not know when to use it |
| Policy plus `subagent` | The model can make a complexity-based delegation decision and Runtime can execute it |
| Explicit catalog omits `subagent` | Runtime preserves the built-in orchestration tools |

## Model-driven subagent flow

```text
user submits a complex task
        |
        v
Runtime injects the built-in role policy
        |  model understands complexity and independent boundaries
        v
model calls subagent or subagent_fork
        |
        v
tool validation and permission boundary
        |
        v
Subagent Coordinator creates an independent child Session
        |
        +-- child execution, events, permissions, and timeout isolation
        +-- parallel child results
        +-- Runtime settlement summary
        |
        v
parent model compares, verifies, and delivers the result
```

This is model-driven tool use, not a keyword matcher over the user's text. Runtime guarantees the boundaries around that decision:

- the built-in role policy remains present;
- `subagent` and `subagent_fork` remain in the model catalog when available;
- explicit workflow catalogs cannot accidentally remove orchestration tools;
- child creation, permissions, cancellation, recovery, and settlement are Runtime-controlled;
- the parent Agent must review child results.

## Where each requirement belongs

| Requirement | Recommended layer | Example |
| --- | --- | --- |
| Rules for every Agent task | Built-in role or product Runtime policy | Decompose complex work and verify delegated results |
| Team-wide Runtime behavior | Custom global role | Use Chinese and follow team conventions |
| Current task boundary | Session prompt | Only modify the frontend and return a change list |
| A specialized workflow | Skill | Database migration review or accessibility audit |
| Repository facts and local rules | Project context | `AGENTS.md`, contribution rules, module boundaries |
| The actual task | Current Prompt | Implement login, run tests, and fix failures |
| Executable abilities | Tool Definition, Plugin, or MCP | File operations, Shell, subagents, external services |

## Debug checklist

When a model does not call a subagent, check in order:

1. Is the `subagent` capability enabled?
2. Does the model request contain `runtime:default-role`?
3. Does the default role mention complexity and delegation?
4. Does the current Tool catalog contain `subagent` or `subagent_fork`?
5. Is an explicit workflow catalog filtering tools?
6. Is the custom role additive rather than replacing the default role?
7. Does the selected model support and return Tool Calling?
8. Was the child rejected by permission, concurrency, depth, timeout, or parent state?
9. Are `subagent.started`, `subagent.failed`, and `subagent.result.ready` events present?

## Implementation references

- [Default role policy](../../packages/nexum-core/src/prompts/default-role.txt)
- [Coding Loop assembly](../../packages/nexum-core/src/index.ts)
- [Local Tool Definitions](../../packages/nexum-application/src/local-tools.ts)
- [Session Tool catalog](../../packages/nexum-application/src/session-tool-runtime.ts)
- [Subagent quickstart](../../QUICKSTART.md#subagent)
