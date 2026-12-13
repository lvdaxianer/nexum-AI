# skills

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

`skills/` 是项目级 Skill 注册目录。Skill 把领域流程、参考资料、脚本和评测用例组织成可发现、可校验、可授权调用的能力单元。

## 目录职责

- 每个 Skill 使用一个独立目录，入口通常是 `SKILL.md`。
- `references/` 保存领域参考资料和契约快照。
- `scripts/` 保存漂移检查、生成和自动化验证脚本。
- `evals/` 保存评测输入、期望结果或回归样例。
- `README.md` 说明安装方式、依赖、边界和验证命令。

宿主在启动 Runtime 时通过 `builtins` 声明内置 Skill 的源目录；Runtime 会把它们复制到
受控的 `<skillRoot>/.nexum/skills`。其他 Skill 通过 Skill REST API、Session 创建参数或
Runtime 的 `skill_registry` Tool 动态注册，注册时也复制到受控目录。

Runtime 不再通过 `skillRoots` 自动扫描项目目录。源目录只在内置 Skill 安装以及注册/更新
时读取，运行期间只使用 `skillRoot` 下的受控副本。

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
- `path` 必须是 Runtime Server 可访问的本地 Skill 源目录绝对路径，只在注册或更新时使用；目录中必须包含 `SKILL.md`。
- `path` 不支持相对路径、URL 或 `SKILL.md` 文件路径。Runtime Tool 不会把相对路径自动解析到当前 Session 工作目录。
- `name` 注册后不可通过普通更新修改；改名必须作为独立迁移操作处理。

Runtime 使用一个受控 `skillRoot`；未传入时默认为当前运行用户的家目录，显式传入时必须是绝对路径。
注册的 Global（内置和注册）Skill 统一位于 `<skillRoot>/.nexum/skills/<name>`；内置/注册的区别
保存在元数据中。Session Skill 位于
`<skillRoot>/.nexum/sessions/<session_id>/skills/<name>`。这里的 `path` 始终是调用方提供的
源目录，不是注册后的落地目录；注册、更新时 Runtime 会把源目录复制到上述受控位置。

内置 Skill 的配置示例：

```ts
createLocalRuntime({
  skillRoot: "/var/lib/nexum",
  builtins: [{ name: "code-review", path: "/opt/nexum/skills/code-review" }],
})
```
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

Runtime Tool 的 `path` 示例必须使用 Server 主机上的绝对路径。若 Skill 是通过当前
Session 的文件工具创建的，也要先取得该文件在 Server 主机上的绝对目录路径；只使用
`.skill-src-tmp/code-review` 这类相对路径会被拒绝。

Runtime Tool 的所有写操作（`register`、`add`、`update`、`unregister`、`remove`、`delete`）
必须显式传入 `scope`。要绑定当前 Session，使用 `scope: "session"`；要写入全局注册表，使用
`scope: "global"`。省略 `scope` 不会默认写入 Global，而是直接返回参数错误，避免 Session Skill
误注册到全局目录。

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

`session add`/`session update` 在复制并校验后会立即启用当前 Session Skill，因此除了外层的
`skill.manage` 还会检查 `skill.use`。普通模式下如果没有既有策略，Runtime 会发出
`permission.requested`，控制面应展示审批；目标模式会自动允许该请求，不会弹窗。只有
`skill.manage` 通过并不代表 Session Skill 已启用。

如果注册失败，Runtime Tool 会返回稳定的失败原因。常见错误包括：

- `NEXUM_SKILL_SOURCE_INVALID`：目录缺少有效的 `SKILL.md` 或 frontmatter。
- `NEXUM_SKILL_NAME_MISMATCH`：请求的 `name` 与 `SKILL.md` frontmatter 中的 `name` 不一致。
- `NEXUM_SKILL_SOURCE_UNAVAILABLE`：Server 无法访问指定目录。
- `NEXUM_SKILL_PERMISSION_DENIED`：Session Skill 启用所需的 `skill.use` 权限未获批准。

## 验证

每个 Skill 以自身 README 中的命令为准。Registry 的通用发现、校验、注册、权限和激活能力由 Nexum Core 测试覆盖。
