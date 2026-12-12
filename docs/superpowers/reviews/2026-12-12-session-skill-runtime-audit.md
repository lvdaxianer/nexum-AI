# Session Skill Runtime 审查

## 范围

审查 Core、Application、Persistence、Integration、Server、Protocol、Client
和相关文档；重点检查受控目录复制、Session 隔离、metadata-only catalog、
CRUD 幂等、权限、Fork、删除级联和 lazy Tool Provider。

## 必须修复

无。

## 应该修复

无未处理项。Global `skill_registry` mutation 已通过 Core 的
`skill.manage` action 归一化；Session mutation 继续由 `skill.use` 和
Session ownership 校验保护。REST 入口由 Server 的统一鉴权/trace 边界保护。

## 可优化

- 当前仓库没有 `packages/nexum-client` 的 `generate` script，因此无法按约定
  重新生成 Client；本次只更新了现有 canonical Client source，并在交付中保留
  该证据。后续若补齐 codegen，应把这些手写 surface 迁移回生成流程。
- Global 外部注册源仍由调用方持有，Session 源才复制到受控目录；如果未来要
  对 Global 注册源也做物理托管，需要新增 sourceRef/ownership 元数据和 Global
  managed-copy 删除策略，不能直接复用 Session 路径。

## 可靠性检查

- Registry lifecycle 使用串行化 mutation；文件 metadata 使用临时文件加 rename。
- Session source copy 使用临时目录、备份目录和恢复路径；Session 删除、Fork
  失败和初始化失败均有补偿清理。
- SQLite/PostgreSQL/File/Memory composition 都注册 metadata store；Session
  cascade 不删除 Global namespace。
- 对外响应只返回安全 Skill summary，不返回内部 managed path、源文本或凭据。
- `skill_registry` 的 `register/add/update/delete/remove` mutation 均归一化为
  `skill.manage`；读取类操作使用 `skill.read`。

## 证据

- `bun run check`：通过。
- `bun run typecheck:tsc`：通过。
- `bun run verify:docs`：通过。
- `openspec validate session-skill-runtime --strict`：通过。
- Core Skill/Tool/Subview tests、Application Skill/Tool/Subagent tests、
  Integration local source tests、Persistence composition/File/SQLite/Postgres
  tests、Server Skill API tests：通过。
- 后续加固：Session Skill detail/refresh API、更新前权限检查、Session Tool
  disabled-state filtering、受控路径嵌套校验和全局 metadata 清理；对应聚焦
  回归测试通过。
