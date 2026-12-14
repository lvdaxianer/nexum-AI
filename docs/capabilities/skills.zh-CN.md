# Skill 能力

[English](skills.md) · 简体中文 · [日本語](skills.ja-JP.md) · [한국어](skills.ko-KR.md) · [Español](skills.es.md) · [Português (Brasil)](skills.pt-BR.md) · [繁體中文](skills.zh-TW.md)

状态：现状基线

权威来源：`packages/nexum-core/src/skill-registry.ts`、`packages/nexum-core/src/skill-invocation.ts`、`packages/nexum-integrations/src/local-skill-source.ts`、`packages/nexum-application/src/skill-registry.ts`

最后核对：2026-11-27

## 1. Skill 包与安全摘要

当前只支持 `local-directory` 来源。一个可用 Skill 是目录中的 `SKILL.md` 加可选的 `references/`、`scripts/` 等相对文件。`SKILL.md` 必须有 frontmatter 的 `name` 和 `description`；`version` 可选，Skill ID 必须匹配小写字母、数字和连字符。

Runtime 只使用一个受控 `skillRoot`（未传入时默认为当前运行用户的家目录），不再扫描当前工作目录或通过 `skillRoots` 自动发现项目目录。宿主通过 `builtins` 显式声明内置 Skill 源目录。

Registry 对外只返回安全摘要：

| 字段                                   | 说明                                               |
| -------------------------------------- | -------------------------------------------------- |
| `id`、`name`、`description`、`version` | Skill 元数据                                       |
| `digest`                               | 所有相对文件路径和内容生成的稳定 SHA-256 摘要      |
| `fileCount`、`files`                   | 文件数量和完整相对清单                             |
| `status`                               | `ready`、`invalid` 或 `conflict`                   |
| `diagnostics`                          | 可展示的校验诊断，不含绝对路径、凭据或原始命令输出 |
| `sourceType`                           | 当前为 `local-directory`                           |
| `sourceKind`                           | `builtins` 配置项为 `builtin`，API/Tool 来源为 `registered` |

扫描会拒绝缺少 `SKILL.md`、非法 frontmatter、符号链接、越界路径、不可读文件、超出单文件大小限制的目录。多个来源出现相同 Skill ID 时状态为 `conflict`，不会静默择一；`invalid` 和 `conflict` Skill 不能激活。

## 2. Registry 生命周期

Application 负责把 Integration 的 `NexumSkillSource` 和 Persistence 的注册 Store 组合为 Registry：

```text
配置 builtins / 注册 name + path
  → LocalSkillSource 扫描目录
  → Application 聚合候选并处理 duplicate
  → Persistence 保存 Skill name、path、digest、status、diagnostics
  → Server 暴露安全摘要
```

服务启动时会安装配置的 `builtins`，后续只从受控目录和元数据恢复 Skill；不会扫描项目目录。

`skillRoot` 可省略，默认使用当前运行用户的家目录；显式传入时必须是绝对路径。内置和注册的全局 Skill 统一复制到
`<skillRoot>/.nexum/skills`，通过元数据区分 `builtin` 与 `registered`；会话私有 Skill
位于 `<skillRoot>/.nexum/sessions/<sessionID>/skills`。
Global/Session 注册的 `path` 是调用方提供的源目录绝对路径；它只在注册或更新时读取，
后续激活使用受控副本。元数据索引保存 Skill ID、描述、
摘要、状态、摘要 digest 和受控路径；列表和目录注入只读元数据，真正激活时才读取 Skill 文件。

运行期间新增 Skill 不会被自动监听或发现。外部产品应调用 name/path 注册接口；重复注册同一 `name` 且内容 digest 不变是幂等的。内置和注册的全局 Skill 共用受控目录，元数据区分来源；取消注册只删除受控副本，不会删除调用方原始源目录。

```text
内置 Skill：服务启动时按 `builtins: [{ name, path }]` 安装
外部新增 Skill：POST /api/nexum/skills/register，传入 { name, path }
外部取消注册：DELETE /api/nexum/skills/{name}
删除全局副本：DELETE /api/nexum/skills/{name}
Skill 源文件：取消注册或删除受控副本不会删除原始源目录
```

注册接口也支持直接传入最多 64 项的数组；同批次 `name` 不能重复，内容摘要相同的已有项幂等成功，任意一项失败会回滚本批次新建的受控副本和元数据。

## 3. 全局 Skill 与 Session Skill

全局 Skill Registry 以 Runtime 为范围，负责发现、校验和管理可用 Skill
源。会话私有 Skill 也复用同一个 Registry 契约，但源文件会被复制到
`<skillRoot>/.nexum/sessions/<sessionID>/skills/<skillID>`，并通过元数据归属于该
Session；后续激活不再依赖调用方原始路径。Session binding 仍保存
`sessionID`、`skillID`、最近一次 `skillDigest`、`status` 和 `updatedAt`。

可以通过以下 Session 控制接口查看和修改选择：

```http
GET /api/nexum/session/{sessionID}/skills
POST /api/nexum/session/{sessionID}/skills
GET /api/nexum/session/{sessionID}/skills/{skillID}
POST /api/nexum/session/{sessionID}/skills/refresh
PUT /api/nexum/session/{sessionID}/skills/{skillID}
PATCH /api/nexum/session/{sessionID}/skills/{skillID}
DELETE /api/nexum/session/{sessionID}/skills/{skillID}
```

`POST` 和创建 Session 时的 `sessionSkills` 数组元素必须提供 `name`，可选
`path`。只提供 `name` 时复制当前全局 Skill，同时提供 `name + path` 时扫描并
复制本地源；两者都会写入 Session 私有元数据并执行 `skill.use` 权限判断。`PATCH` 原子
替换私有副本并保留 binding；`DELETE` 删除 binding 和私有源；`PUT` 保留为
只启用全局 Skill 的兼容接口，不创建私有副本。全局和会话的增删改查也可
通过 `skill_registry` Runtime Tool 完成，传入 `scope=session` 即绑定当前会话。Runtime
Tool 的 `path` 必须是 Server 可访问的本地 Skill 源目录绝对路径，目录中必须包含
`SKILL.md`；相对路径、URL 和直接指向 `SKILL.md` 文件的路径都会被拒绝，Runtime
不会自动按当前 Session 工作目录解析相对路径。所有写操作都必须显式传入
`scope=global` 或 `scope=session`；省略 scope 会被拒绝，不会默认写入 Global。

启用后的 binding 会在后续模型请求中恢复为当前 Session 的 Skill 描述目录；目录只包含
安全 metadata，不读取未选择 Skill 的 `SKILL.md`、references 或 scripts。目录包含所有
ready Global Skill 和当前 Session 已启用的 ready Session Skill，不包含其他 Session 的
Skill；同名时 Session Skill 覆盖 Global Skill，并保留作用域信息。Skill 缺失、失效或
冲突时状态显示为 `unavailable`，并安全跳过。binding 不会自动注入完整 Skill 指令；
模型可根据描述自行判断候选，显式 `@skill` 仍然只作用于当前 Prompt，保留 mention
元数据并在激活后加载完整 `SKILL.md`。两种来源命中同一个 Skill 时，会话私有 Skill
优先，不能重复激活。

## 4. 显式激活

用户在 Prompt 中写入 `@<skill-id>` 时，Invocation Port：

1. 按原始输入顺序解析 mention，保留 UTF-16 `start`、`end` 和原文 `text`。
2. 对相同 ID 只保留首次 mention，避免重复审批和重复注入。
3. 查询 Registry 摘要；不存在返回 `skill_not_found`，非 `ready` 返回 `skill_not_ready`。
4. 对每个 Skill 串行发起 `skill.use` Permission 请求。
5. 允许后读取 `SKILL.md`，生成带 `sourceID: skill:<id>` 的临时 system message。
6. Coding Loop 发布 `skill.activated`；激活失败发布 `skill.failed`，并按 Session 失败/取消语义收敛。

Skill 原文进入本轮模型上下文，不进入普通 canonical history。Skill 触发的 shell、读写和外部调用仍必须经过正常 Tool/Permission 边界，Skill 不能绕过沙箱或权限。

Skill 描述目录本身只用于模型判断候选，不产生 `skill.activated` 事件，也不会触发
`skill.use` 或 Provider 加载；只有显式结构化 Skill 引用才会进入完整激活流程。

## 5. Session Tool 声明与 Provider

Skill 可以在 `SKILL.md` frontmatter 声明多个 Provider 的 Tool：

```yaml
tools:
  - provider: dix
    names: [dx_create_dip, dx_validate_dip]
```

声明只描述“需要什么”；Tool 实现由宿主通过 `skillToolProviders` 注册。Provider 可以封装本地函数、MCP 或 HTTP，并在 Session 的 Tool catalog 解析时才懒加载。Provider 的 `execute` 仍经过现有 Permission、取消、超时和事件边界。

Session Skill binding 和 Session Tool binding 都只持久化安全元数据，不保存
函数、Skill 原文、连接对象或凭据。每次模型请求前，Runtime 会把当前
Session binding 与全局 Registry reconcile，再合并有效的 Session Tool 与全局
Tool；同名时 Session Tool 优先。Skill 从 `A/B/C` 更新为 `A/D` 后，下一次请求
立即看到 `A/D`，历史消息不需要改写。

完整的 local、MCP、HTTP Provider 示例见 [Skill Session Tool 案例](../examples/session-tool-runtime.zh-CN.md)。

## 6. 页面和 API 行为

页面加载 Skill 列表后支持 `@` 建议、选择和已附加 chip；发送 Prompt 后根据 `skill.activated` 或 `skill.failed` 更新运行时间线。校验失败保留诊断，并允许 refresh；内置显示“删除 Skill”，外部显示“取消注册”，两者都要确认且失败后保留可操作行。

对应 HTTP 操作包括列表、详情、注册、更新、刷新、校验、激活、取消注册、
删除全局源和会话 Skill 增删改。外部项目新增全局 Skill 时提交
`{ "name": "code-review", "path": "/path/to/skill" }` 到
`POST /api/nexum/skills/register`；
会话新增 Skill 时提交到 `POST /api/nexum/session/{sessionID}/skills`，服务端
会复制到受控目录；端点字段与错误码见 [Nexum HTTP API](../../apis/nexum.zh-CN.md)。

## 7. 相关入口

- [Skill Registry 规范](../../openspec/specs/headless-skill-registry/spec.md)
- [Skill 控制规范](../../openspec/specs/headless-skill-control/spec.md)
- [Skill Invocation 规范](../../openspec/specs/headless-skill-invocation/spec.md)
- [Skill Registry 测试](../../packages/nexum-core/test/skill-registry.test.ts)
- [Skill Invocation 测试](../../packages/nexum-core/test/skill-invocation.test.ts)
- [Skill API 测试](../../packages/nexum-server/test/skill-api.test.ts)
