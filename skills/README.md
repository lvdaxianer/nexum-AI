# skills

`skills/` 是项目级 Skill 注册目录。Skill 把领域流程、参考资料、脚本和评测用例组织成可发现、可校验、可授权调用的能力单元。

## 目录职责

- 每个 Skill 使用一个独立目录，入口通常是 `SKILL.md`。
- `references/` 保存领域参考资料和契约快照。
- `scripts/` 保存漂移检查、生成和自动化验证脚本。
- `evals/` 保存评测输入、期望结果或回归样例。
- `README.md` 说明安装方式、依赖、边界和验证命令。

仓库不内置具体业务 Skill。宿主可以通过 `skillRoots` 配置一个或多个外部 Skill 目录，
也可以通过 Skill REST API 或 Runtime 的 `skill_registry` Tool 动态注册。

## 维护边界

Skill 内容由 Core 的注册、校验和权限流程控制；目录中的说明不能绕过运行时权限。安装时复制完整 Skill 目录，不要只复制 `SKILL.md`。

## 注册参数

注册请求统一使用以下对象：

```json
{
  "name": "code-review",
  "path": "/workspace/skills/code-review"
}
```

- `name` 是 Skill 的稳定唯一标识，也是 `SKILL.md` frontmatter 中的 `name`。
- `path` 是服务端可访问的源目录，只在注册或更新时使用。
- `name` 注册后不可通过普通更新修改；改名必须作为独立迁移操作处理。
- 注册时 `name` 与源目录中的 Skill name 不一致会被拒绝。
- 相同 `name` 和相同内容重复注册是幂等操作；相同 `name` 但内容不同必须调用更新接口。

Global Skill 注册：

```http
POST /api/nexum/skills/register
Content-Type: application/json

{ "name": "code-review", "path": "/workspace/skills/code-review" }
```

Global Skill 更新：

```http
PUT /api/nexum/skills/code-review
Content-Type: application/json

{ "name": "code-review", "path": "/workspace/skills/code-review-v2" }
```

删除、取消注册、查询和刷新均使用 `name` 作为资源标识。删除请求不需要再提供源路径。

Runtime 阶段可以直接调用 `skill_registry` Tool，参数与 REST 保持一致：

```json
{
  "operation": "register",
  "scope": "global",
  "name": "code-review",
  "path": "/workspace/skills/code-review"
}
```

Session Skill 使用同一套参数。传入 `name + path` 会复制源目录；只传 `name` 会复制已有
Global Skill：

```json
{
  "operation": "add",
  "scope": "session",
  "name": "code-review",
  "path": "/workspace/skills/code-review"
}
```

所有 Session Skill 源文件都复制到受控目录，并由 metadata index 保存内部路径、digest、
文件清单和状态；模型目录注入只使用安全摘要，激活时才读取完整 Skill 内容。

## 验证

每个 Skill 以自身 README 中的命令为准。Registry 的通用发现、校验、注册、权限和激活能力由 Nexum Core 测试覆盖。
