# Spec Delta

## ADDED Requirements

### Requirement: Skill suggestions SHALL keep same-ID scopes distinguishable

ChatSurface 的 Skill 建议 MUST 同时保留同 ID 的 Global 与当前 Session Skill，并显示可理解的作用域标签；用户选择后发送的结构化引用 MUST 携带对应 Skill 的 namespace。

#### Scenario: Same-ID Global and Session Skills are both selectable

- **GIVEN** Global 和当前 Session 都提供 ID 为 `code-review-spec` 的 ready Skill
- **WHEN** 用户在输入框打开 Skill 建议
- **THEN** 建议列表同时显示两个条目
- **AND** 两个条目的作用域标签分别为 Global 和当前 Session

#### Scenario: Selected scope is preserved in the request

- **GIVEN** 用户选择了同名 Skill 建议中的 Global 条目
- **WHEN** 用户发送 Prompt
- **THEN** `skills` 引用包含 `namespace=global`
- **AND** Core 可以据此选择 Global Skill
