# Design

## 目录模型

`skillRoot` 是受控存储根目录的父目录，不是某一个 Skill 的目录。Runtime
统一使用以下布局：

```text
<skillRoot>/.nexum/skills/<skill_id>
<skillRoot>/.nexum/sessions/<session_id>/skills/<skill_id>
```

当调用方没有传入 `skillRoot` 时，Application/Server 使用 `os.homedir()`；
传入值必须是绝对路径并在边界处校验。Session 的工作目录 `directory` 与
`skillRoot` 相互独立。

## 来源与受控副本

注册参数中的 `path` 是调用方提供的 Skill 源目录，只在注册或更新时读取。
Global 注册、Builtin 安装和 Session 注册都会复制到受控目录；之后 Registry
从受控副本和 metadata 恢复，不扫描调用方项目目录，也不依赖原始源目录。

Session 省略 `path` 时从已有 Global 受控副本复制。Session 复制和 fork 都使用
目标 Session ID 计算目标目录，不能回退到 Global 目录。

## 内置 Skill

内置 Skill 通过 `builtins: [{ name, path }]` 显式声明。启动时校验源目录并复制
到 Global 受控目录，metadata 的 `sourceKind` 标记为 `builtin`。普通注册使用
相同的 Global 受控目录，但 metadata 标记为 `registered`。

## 迁移边界

删除 `roots` 后，旧的目录自动发现不再发生。需要随 Runtime 提供的 Skill 必须
改为 `builtins`；需要运行期间添加的 Skill 必须调用显式 `name + path` 注册接口。

## 失败处理

- `skillRoot` 为空字符串或非绝对路径时立即返回稳定配置错误。
- 源目录不可读、缺少有效 `SKILL.md` 或 name 不匹配时不生成受控副本。
- 复制失败时保留旧受控副本和 metadata，避免更新操作留下半成品。
