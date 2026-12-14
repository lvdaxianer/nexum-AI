# headless-skill-invocation Specification

## Purpose
为无 UI 依赖的 Session Prompt 提供 Skill 的显式激活、权限控制、生命周期事件和模型可见描述目录。

## Requirements

### Requirement: Resolve explicit skill mentions

The Session prompt pipeline SHALL resolve ready Skills explicitly supplied by the caller, preserve explicit mention ranges, and attach selected Skill metadata to the owning user message. Session Skill bindings SHALL limit the descriptions visible to the owning Session but SHALL NOT automatically activate every enabled Skill. Plain `@<skill-id>` text without an explicit Skill record SHALL remain ordinary user content.

#### Scenario: Selected skill is attached

- **GIVEN** `metric-view-lifecycle` is registered and the prompt contains a structured Skill record for `@metric-view-lifecycle`
- **WHEN** the prompt is admitted to a Session
- **THEN** the user message contains one Skill attachment with the matching ID and mention range
- **AND** the model context contains the Skill instructions and the prompt text

#### Scenario: Mentioned skill is attached

- **GIVEN** `metric-view-lifecycle` is registered and the prompt contains a selected structured `@metric-view-lifecycle` mention
- **WHEN** the prompt is admitted to a Session
- **THEN** the user message contains one Skill attachment with the matching ID and mention range
- **AND** the model context contains the Skill instructions and the prompt text

#### Scenario: Session-enabled skill is attached

- **GIVEN** `review` is enabled for Session A and the prompt contains no explicit Skill record
- **WHEN** the prompt is admitted to Session A
- **THEN** the model context contains the current `review` description in the Session-visible catalog
- **AND** the model context does not contain `review` instructions solely because the binding is enabled
- **AND** Session B does not receive `review` from Session A's binding

#### Scenario: Explicit and enabled duplicates are coalesced

- **GIVEN** `review` is visible in the Session catalog and the prompt also contains a structured `@review` record
- **WHEN** the prompt is admitted to Session A
- **THEN** the Skill instructions are injected once
- **AND** the explicit mention metadata remains attached to the user message

#### Scenario: Plain text does not activate a skill

- **GIVEN** the prompt text contains `@metric-view-lifecycle` but the caller supplies no structured Skill record
- **WHEN** the prompt is admitted to a Session
- **THEN** no full Skill attachment or Skill activation event is produced
- **AND** the model receives the text as ordinary user content

#### Scenario: Unknown mention is safe

- **GIVEN** the structured Skill list contains `missing-skill`
- **WHEN** the prompt is admitted
- **THEN** the request returns a stable not-found diagnostic
- **AND** the coding loop does not execute tools for that request

#### Scenario: Unknown selected skill is safe

- **GIVEN** the structured Skill list contains `missing-skill`
- **WHEN** the prompt is admitted to a Session
- **THEN** the request returns a stable not-found diagnostic
- **AND** the coding loop does not execute tools for that request

#### Scenario: Unknown enabled skill is safe

- **GIVEN** Session A has a persisted binding for `missing-skill`
- **WHEN** the prompt is admitted to Session A
- **THEN** the request does not inject Skill instructions or a missing catalog entry
- **AND** the binding is exposed as unavailable with a safe diagnostic

### Requirement: Apply skill permission and lifecycle controls

Skill activation SHALL be governed by `skill.use` permission, emit ordered activation/failure events, and resolve pending Skill work on Session cancellation.

#### Scenario: Denied skill does not run

- **GIVEN** a policy denies `skill.use` for the requested Skill
- **WHEN** the user mentions the Skill
- **THEN** the Session pauses for the existing Permission decision or fails with a stable denial
- **AND** no Skill script or external tool is executed

#### Scenario: Cancellation is terminal

- **GIVEN** Skill activation or a Skill-driven tool request is pending
- **WHEN** the user cancels the run
- **THEN** the pending request is resolved as cancelled
- **AND** no later Skill/tool event claims success

### Requirement: Keep Skill execution inside existing tool boundaries

Skill instructions and Skill-declared Session Tools SHALL not create a bypass around coding-loop tools, file sandboxing, HTTP policy, or Permission decisions; all side effects SHALL remain observable as normal tool events. Session Tool execution SHALL verify the owning Session binding before dispatching to a Provider binding.

#### Scenario: Skill requests a shell check

- **GIVEN** the Skill instructions request a local script check
- **WHEN** the model attempts to run it
- **THEN** the request appears in the normal Permission queue with its bounded resource
- **AND** allow/deny/cancel produces the same terminal semantics as any other tool request

#### Scenario: Session Tool is used by its owner

- **GIVEN** Session A has an active binding for `dx_create_dip`
- **WHEN** the model issues a Tool request for Session A and that name
- **THEN** the request is dispatched through the Provider binding after the normal policy checks

#### Scenario: Session Tool crosses Session boundaries

- **GIVEN** Session A has an active binding for `dx_create_dip`
- **WHEN** a Tool request for Session B names `dx_create_dip`
- **THEN** the request is rejected as unavailable for Session B
- **AND** the Provider is not invoked

### Requirement: Skill activation SHALL reconcile declared Session Tools

When a Skill is explicitly activated, the invocation pipeline SHALL resolve its declared Tool Providers and Tool names into Session-scoped binding metadata. Provider implementations SHALL remain lazy, and a Provider failure SHALL not make unrelated Skill descriptions or instructions unavailable.

#### Scenario: Activation records declared tools

- **GIVEN** an explicitly selected Skill declares `dx_create_dip` and `dx_validate_dip`
- **WHEN** the Skill is activated for Session A
- **THEN** Session A records the Skill digest, Provider ID, and declared Tool names
- **AND** the model catalog for Session A can resolve those Tools on demand

#### Scenario: Enabled Skill restores declared tools

- **GIVEN** Session A has a persisted enabled binding for a Skill declaring `dx_create_dip`
- **WHEN** Session A starts a model request without selecting that Skill
- **THEN** the Skill description is available in the Skill catalog
- **AND** the Skill's declared Tool Provider is not activated solely by the binding

#### Scenario: Activation does not eagerly load an unused provider

- **GIVEN** a selected Skill declares a Provider with lazy loading
- **WHEN** the Skill activation only injects Skill instructions
- **THEN** the Provider loader is not called until the Session Tool is resolved

#### Scenario: Provider failure does not bypass Skill controls

- **GIVEN** a selected Skill declares a Tool whose Provider cannot be loaded
- **WHEN** the Session Tool catalog is resolved
- **THEN** the unavailable Tool is omitted from the model catalog
- **AND** the activation and failure remain visible through the normal Session event and Permission boundaries

### Requirement: Explicit Skill references SHALL preserve and enforce namespace

Structured Skill references SHALL preserve an optional `global` or `session` namespace. When a namespace is supplied, invocation SHALL resolve the matching scope exactly; when omitted, legacy Session-first resolution SHALL remain supported.

#### Scenario: Global reference wins over same-ID Session Skill

- **GIVEN** Global 和当前 Session 都注册了 ID 为 `code-review-spec` 的 ready Skill
- **WHEN** Prompt 携带 `namespace=global` 的结构化 `@code-review-spec` 引用
- **THEN** 注入 Global Skill 的指令和 digest
- **AND** 不读取或注入 Session Skill 的指令

#### Scenario: Session reference selects the Session Skill

- **GIVEN** Global 和当前 Session 都注册了相同 ID 的 ready Skill
- **WHEN** Prompt 携带 `namespace=session` 的结构化引用
- **THEN** 注入当前 Session Skill 的指令和 digest

### Requirement: Stale Skill reads SHALL produce a stable diagnostic

Skill activation SHALL convert a missing or unreadable `SKILL.md` discovered after summary validation into a stable `skill_not_ready` diagnostic without exposing the underlying filesystem exception.

#### Scenario: SKILL.md disappears during activation

- **GIVEN** 引用的 Skill 在摘要校验时为 ready
- **WHEN** 读取主说明文件时发现 `SKILL.md` 已不存在
- **THEN** Prompt 以 `skill_not_ready` 诊断结束
- **AND** Coding Loop 不执行模型或 Skill 工具

### Requirement: Invocation SHALL expose a Session-visible Skill catalog

Before model execution, the prompt pipeline SHALL expose safe descriptions for every ready Global Skill and every ready Session Skill enabled for the owning Session. The catalog SHALL exclude other Sessions' Skills and SHALL NOT include full Skill source text.

#### Scenario: Merge Global and Session descriptions
- **WHEN** Session A submits a model request with Global Skill `commit` and enabled Session Skill `system-design`
- **THEN** the model context contains both Skill descriptions
- **AND** the context does not contain either Skill's full `SKILL.md` solely because the descriptions were exposed

#### Scenario: Exclude another Session's Skill
- **WHEN** Session B owns a ready Session Skill that is not enabled for Session A
- **THEN** Session A's catalog does not contain Session B's Skill description

#### Scenario: Resolve a same-ID collision
- **WHEN** Global and Session A both expose a ready Skill with the same ID
- **THEN** Session A's catalog contains the Session Skill version once
- **AND** the catalog entry identifies the Session scope

#### Scenario: Build a catalog without reading unselected sources
- **WHEN** a model request builds its Skill catalog without an explicit Skill reference
- **THEN** the Registry metadata is sufficient to build the catalog
- **AND** the runtime does not read `SKILL.md`, references, or scripts for an unselected Skill
