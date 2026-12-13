# Design

## Context

Global builtin Skill 的注册地址指向受控目录 `<skillRoot>/.nexum/skills/<id>`。删除流程先移除持久化注册记录，再调用本地来源删除目录；删除失败时会恢复注册记录，以避免状态与文件系统不一致。目录已经不存在属于目标状态已经满足的情况，不应阻塞清理注册状态。

## Decision

在本地 Skill 来源的 `removeSkillDirectory` 中：

1. 继续校验受控 Global 根目录是实际目录，防止配置错误或符号链接被误处理。
2. 校验目标路径位于受控根目录的直接子目录中。
3. 目标目录不存在时直接返回成功，形成幂等删除。
4. 目标存在但不是实际目录或是符号链接时继续失败。
5. 目标存在且为实际目录时仍使用递归删除；删除过程中的权限或其他 I/O 错误继续向上抛出，由 Registry 恢复注册记录并返回稳定错误。

这样只吸收明确的“目标不存在”状态，不会把权限错误或路径安全错误伪装成成功。

## Verification

- 先新增失败测试：删除已被移除的 builtin 目录后，Registry 应成功且列表为空。
- 实现最小改动后运行 `packages/nexum-core` 与 `packages/nexum-integrations` 相关测试。
- 运行根目录 `bun run check`，并通过现有 HTTP/页面测试确认失败语义和成功后的列表更新未回归。
