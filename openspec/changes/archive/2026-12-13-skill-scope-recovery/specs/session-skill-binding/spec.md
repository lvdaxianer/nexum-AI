# Spec Delta

## ADDED Requirements

### Requirement: Session Skill reconciliation SHALL refresh stale sources before invocation

在恢复或执行 Session 的 enabled Skill 之前，Runtime MUST 重新校验其受控来源；已删除或已失效的来源 SHALL 被标记为 unavailable 或从可激活集合中移除，且不得阻断不依赖该 Skill 的 Session Prompt。

#### Scenario: Deleted Session Skill does not fail the next Prompt

- **GIVEN** Session A 持久化了 enabled Skill，但其目录已被删除
- **WHEN** Session A 提交下一条不要求该 Skill 的 Prompt
- **THEN** 该 binding 被标记为 unavailable 或被清理
- **AND** Prompt 不注入失效 Skill，Coding Loop 仍可正常进入模型执行

#### Scenario: Recreated valid Session Skill can recover

- **GIVEN** Session A 的 Skill 来源暂时失效并已被标记 unavailable
- **WHEN** 来源恢复为有效的 `SKILL.md` 且 Registry 刷新成功
- **THEN** Session binding 可以恢复为 enabled
- **AND** 后续 Prompt 使用最新 Skill digest 和指令
