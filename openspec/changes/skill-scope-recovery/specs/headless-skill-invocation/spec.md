# Spec Delta

## ADDED Requirements

### Requirement: Explicit Skill references SHALL preserve and enforce namespace

结构化 Skill 引用可以声明 `global` 或 `session` 作用域；调用方声明作用域时，Session prompt pipeline MUST 只从该作用域解析对应 Skill，不得被另一个作用域的同 ID Skill 覆盖。未声明作用域的旧引用 SHALL 保持向后兼容。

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

Skill 在摘要校验后于实际读取前失效时，激活流程 MUST 将失败转换为稳定的 Skill 不可用诊断，并 SHALL 阻止 Coding Loop 继续执行该 Prompt；诊断不得暴露原始文件系统异常。

#### Scenario: SKILL.md disappears during activation

- **GIVEN** 引用的 Skill 在摘要校验时为 ready
- **WHEN** 读取主说明文件时发现 `SKILL.md` 已不存在
- **THEN** Prompt 以 `skill_not_ready` 诊断结束
- **AND** Coding Loop 不执行模型或 Skill 工具
