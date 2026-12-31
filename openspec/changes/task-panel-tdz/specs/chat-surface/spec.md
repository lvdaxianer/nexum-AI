## ADDED Requirements

### Requirement: 任务看板依赖必须先完成初始化

ChatSurface MUST declare every reactive signal used by the task progress memo before creating that memo, so the component can render without a temporal-dead-zone runtime error.

#### Scenario: ChatSurface mounts with no subagents

- **WHEN** ChatSurface mounts before any subagent data is loaded
- **THEN** the task progress memo evaluates to an empty state without throwing

#### Scenario: ChatSurface mounts with subagents

- **WHEN** subagent catalog data is loaded during or after mount
- **THEN** the task progress memo can reactively read the catalog and render task progress
