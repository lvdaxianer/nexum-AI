# Proposal

## Why

Skill 的受控目录规则已经确定为单一 `skillRoot` 加固定 `.nexum` 子目录，
但当前实现仍保留旧的 `roots` 自动发现入口，并在部分 Runtime 入口中默认使用
`cwd`。这会让原始 Skill 目录、项目工作目录和 Runtime 受控目录混淆，导致
Session Skill 看起来像写入了错误位置。

## What Changes

- 删除 Runtime/Local Skill Source 的 `roots` 自动发现配置。
- 只通过 `builtins: [{ name, path }]` 声明并安装内置 Skill。
- 未传 `skillRoot` 时默认使用当前用户家目录；显式值仍必须是绝对路径。
- 保持固定目录布局：Global 为 `<skillRoot>/.nexum/skills`，Session 为
  `<skillRoot>/.nexum/sessions/<session_id>/skills`。
- 明确 `path` 只是注册或更新时用户提供的源目录，后续读取使用受控副本。
- 更新工具描述、模块文档和测试，避免把源目录解释为注册落地目录。

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `headless-skill-registry`: 修改 Skill Root 默认值、来源发现和受控目录布局要求。

## Impact

- 影响 `nexum-integrations` 的本地 Skill 来源、`nexum-application` 的 Registry
  配置、Server 启动配置、Skill Runtime Tool 描述和相关文档/测试。
- 移除 `roots` 配置属于公共 Runtime 构造参数的行为收紧；内置 Skill 应迁移到
  `builtins` 配置。
