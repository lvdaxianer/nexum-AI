# Proposal

## Why

当前 Session Skill binding 会让所有已启用的 Skill 在每次 Prompt 中自动读取并注入完整 `SKILL.md`，导致用户只为缩小候选范围而配置的 Session Skill 仍然大量占用模型上下文，并可能让模型混淆多个 Skill。需要把“可见 Skill 描述”与“实际 Skill 激活”分开，让模型基于当前会话可见的描述自行判断使用对象。

## What Changes

- 在每次模型请求中构建 Session-visible Skill catalog，包含所有 ready Global Skill 和当前 Session 的 ready Session Skill 的安全描述。
- Session Skill binding 只限制当前会话可见的候选 Skill，不再自动读取或注入所有已启用 Skill 的完整 `SKILL.md`。
- 保留显式结构化 `@skill` 的激活、权限、完整指令注入、Tool declaration 和生命周期事件语义。
- 同名 Skill 在当前 Session 的 catalog 中使用 Session 版本覆盖 Global 版本，并保留作用域信息供模型区分。
- 未选中的 Skill catalog 构建只读取 metadata，不读取 `SKILL.md`、references 或 scripts。
- 更新 Skill Invocation、Session Skill binding 的规范、测试和中文能力文档。

## Capabilities

### New Capabilities

无。本变更调整既有 Skill catalog 与 invocation 行为。

### Modified Capabilities

- `headless-skill-invocation`: 模型请求先暴露当前 Session 可见的 Skill 描述；只有显式选择的 Skill 才读取完整指令。
- `session-skill-binding`: Session binding 从“自动注入完整指令”调整为“限制当前 Session 的 Skill 描述候选范围”。

## Impact

- Core：调整 `NexumSkillInvocationPort` 的 catalog 构建和完整 Skill 激活边界。
- Core tests：覆盖 Global/Session 可见范围、同名优先级、未选 Skill 不读取源文件和显式激活。
- 文档与 OpenSpec：同步 Session Skill 和 Skill Invocation 的行为契约。
- 不修改 Protocol 或 Server `HttpApi`，不需要重新生成 Client 文件。
