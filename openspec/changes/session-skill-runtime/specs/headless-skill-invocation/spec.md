# Spec Delta

## ADDED Requirements

### Requirement: Invocation SHALL resolve a Session-visible metadata catalog

Before model execution, the prompt pipeline SHALL expose descriptions for all ready global Skills plus the current Session's ready private Skills, while excluding other Sessions' private Skills and full Skill source text.

#### Scenario: Merge global and private descriptions
- **WHEN** Session A submits a model request
- **THEN** the catalog contains global Skill summaries and Session A's private Skill summaries
- **AND** Session B's private summaries are absent

#### Scenario: Catalog lookup avoids source reads
- **WHEN** the prompt pipeline only builds the Skill catalog
- **THEN** it reads the persisted metadata index
- **AND** it does not read `SKILL.md`, references, or scripts for unselected Skills

### Requirement: Activation SHALL resolve the owning Skill source

When a Skill is explicitly selected or automatically enabled for a Session, invocation SHALL resolve the Skill from the correct global or Session namespace, validate its current status and digest, and read full instructions only for that activated Skill.

#### Scenario: Activate a private Skill
- **WHEN** Session A selects a Skill from `sessions/session-a/skills`
- **THEN** invocation reads that Skill's current `SKILL.md`
- **AND** a request from Session B cannot activate the same private source

#### Scenario: Global and private ID collision
- **WHEN** Session A has a private Skill ID that also exists globally
- **THEN** Session A resolves its private Skill first
- **AND** other Sessions continue resolving the global Skill

### Requirement: Invocation SHALL preserve lazy Tool activation

Skill activation SHALL return normalized Tool declarations and digest metadata, but SHALL NOT load Provider implementations; Provider loading SHALL remain deferred until the current Session Tool catalog is resolved.

#### Scenario: Activate a Skill with declarations
- **WHEN** a selected Skill declares Provider `dix` and Tool `dx_create_dip`
- **THEN** the activation result contains the declaration and digest
- **AND** Provider `dix` has not yet been loaded solely because instructions were injected

#### Scenario: Unavailable private Skill
- **WHEN** metadata marks a private Skill missing or invalid
- **THEN** invocation skips it or returns the stable unavailable diagnostic according to explicit/session activation semantics
- **AND** it does not read or execute the invalid source

