# Proposal

## Why

当内置 Skill 的受控目录已被外部清理、移动或损坏时，Registry 仍保留其注册记录。当前删除操作会把“目标目录不存在”当作文件系统失败，导致孤立的 `invalid` Skill 永远无法从控制台移除。

## What Changes

- 将删除已不存在的受控内置 Skill 目录视为幂等成功。
- 继续对权限不足、符号链接、路径越界和其他真实文件系统错误返回失败，并保留注册记录。
- 增加 Registry 回归测试，覆盖受控目录缺失和真实删除失败的区别。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `headless-skill-registry`: 明确内置 Skill 删除在目标受控目录已经不存在时的幂等行为。

## Impact

- 影响 `packages/nexum-integrations` 的本地受控目录删除实现及 `packages/nexum-core` 的 Registry 测试。
- 不改变 HTTP 路由、SDK 类型或外部注册 Skill 的删除语义。
