# session-skill-binding Specification

## Purpose

为 Nexum 提供按 Session 持久化和恢复 Skill 启用状态的能力，使用户可以让一个 Session 持续使用指定 Skill，同时保持其他 Session 的 Skill 状态独立。

## Requirements

### Requirement: Session SHALL manage enabled Skills independently

Runtime SHALL allow a caller to list, enable, and disable ready Skills for a specific Session. A Session Skill binding SHALL affect only its owning Session, SHALL limit that Session's visible Skill descriptions, and SHALL NOT create a project or workspace scope.

#### Scenario: Enable a Skill for one Session

- **WHEN** a caller enables ready Skill `review` for Session A
- **THEN** Session A lists `review` as enabled
- **AND** Session A's next model context can include the `review` description in its Skill catalog
- **AND** Session B does not list or receive `review` as an enabled Session Skill

#### Scenario: Disable a Skill

- **WHEN** a caller disables Skill `review` for Session A
- **THEN** subsequent model requests for Session A no longer include `review` as a Session-owned catalog entry or automatically inject its instructions
- **AND** the Skill source remains registered and available globally

### Requirement: Session Skill bindings SHALL be durable through an abstract Port

The Runtime SHALL persist only Session Skill binding metadata through a replaceable Persistence Port. The binding SHALL include Session identity, Skill identity, digest, status, and update time, and SHALL NOT include Skill source text, executable code, connections, or credentials.

#### Scenario: Restart restores Session Skills

- **WHEN** a Runtime enables Skill `review` for Session A, stops, and starts with the same Persistence data
- **THEN** the new Runtime lists `review` as enabled for Session A
- **AND** Session A can reconstruct the current `review` description in its catalog
- **AND** Session B's bindings remain unchanged

#### Scenario: Adapter technology is opaque

- **WHEN** a caller supplies any Persistence adapter implementing the Session Skill binding Port
- **THEN** Core and Application restore and use Session Skills without checking the adapter technology

### Requirement: Session Skill bindings SHALL reconcile with the Registry

Before an enabled Session Skill is exposed in a model catalog or explicitly activated, Runtime SHALL verify that the Skill still exists, is ready, and has the same or a newer digest. Missing or non-ready Skills SHALL become unavailable without deleting the source registration.

#### Scenario: Skill source changes

- **WHEN** the Registry digest for an enabled Skill changes before Session A's next request
- **THEN** Runtime refreshes the binding metadata to the current digest before exposing its description or activating its instructions

#### Scenario: Skill becomes unavailable

- **WHEN** an enabled Skill is removed or becomes invalid
- **THEN** Session A does not expose its description or inject its Skill instructions on the next request
- **AND** the binding exposes an unavailable status or safe diagnostic

#### Scenario: Deleted Session Skill does not fail the next Prompt

- **GIVEN** Session A 持久化了 enabled Skill，但其目录已被删除
- **WHEN** Session A 提交下一条不要求该 Skill 的 Prompt
- **THEN** 该 binding 被标记为 unavailable 或被清理
- **AND** Prompt 不暴露失效 Skill 描述、不注入失效 Skill 指令，Coding Loop 仍可正常进入模型执行

#### Scenario: Recreated valid Session Skill can recover

- **GIVEN** Session A 的 Skill 来源暂时失效并已被标记 unavailable
- **WHEN** 来源恢复为有效的 `SKILL.md` 且 Registry 刷新成功
- **THEN** Session binding 可以恢复为 enabled
- **AND** 后续 Prompt 使用最新 Skill description，并在显式选择后使用最新指令和 digest

### Requirement: Session Skill content SHALL remain outside canonical history

Runtime SHALL reconstruct enabled Session Skill descriptions from the current Registry at request time and SHALL reconstruct full instructions only for an explicitly selected Skill. Canonical messages and ordinary history SHALL preserve only explicit user-selected Skill metadata, never the Skill source text or binding executable values.

#### Scenario: Reload a Session

- **WHEN** a client reloads Session A after enabling Skill `review`
- **THEN** the next model request reconstructs the current `review` description in the temporary catalog
- **AND** the full `review` instructions are loaded only if the prompt explicitly selects `review`
- **AND** canonical message history does not contain the Skill source text

### Requirement: Session deletion SHALL clear Session Skill bindings

When a Session is deleted, its current Session Skill bindings SHALL be deleted or tombstoned according to the Persistence Port contract, without affecting global Skill registrations or other Sessions.

#### Scenario: Delete one Session

- **WHEN** Session A is deleted
- **THEN** Session A's Session Skill bindings are no longer returned
- **AND** Session B's bindings and the global Skill Registry remain unchanged
