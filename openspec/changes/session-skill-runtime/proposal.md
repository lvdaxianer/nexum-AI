# Proposal

## Why

当前 Skill Registry 主要把 Skill 来源作为全局注册表处理，Session Skill 只是指向全局 Skill 的 binding，无法满足全局 Skill 与 Session 私有 Skill 的物理隔离、metadata 快速查询、Session Fork 继承以及 Session Tool 优先级要求。模型请求也需要只读取持久化的轻量 metadata catalog，只有 Skill 被激活后才读取完整 `SKILL.md` 并惰性加载 Provider。

现在需要统一 Skill 的文件布局、metadata 索引、控制面和 Runtime 生命周期，避免 API、Runtime Tool、Session 创建和 Fork 形成多套不一致的行为。

## What Changes

- 为 Runtime 增加一个可配置的 `skillRoot`，并约定受控物理布局：所有全局 Skill（内置和注册）统一放在 `<skillRoot>/.nexum/skills`，Session 私有 Skill 放在 `<skillRoot>/.nexum/sessions/<sessionID>/skills`；内置/注册的区别由 metadata 保存。
- 为全局和 Session Skill 建立持久化 metadata index，保存 Skill ID、名称、描述、内部路径、来源、Session 归属、digest、状态、文件清单和 `toolDeclarations`；Skill 源文本、Provider 实例、连接和凭据不进入 metadata。
- 扩展全局和 Session Skill 的增加、查询、更新、刷新、删除 REST API，并保证地址、Skill ID、Session binding 和重试行为幂等。
- 扩展 Runtime Tool，使 Agent 能通过受权限保护的工具执行同一套 Skill 管理和 Session Skill 管理操作。
- 创建 Session 时支持初始化 Session Skill；创建操作复用现有 `skill.use` 权限和 binding 持久化边界。
- Session Skill 的 metadata 描述只对所属 Session 可见；全局 Skill 的描述对所有 Session 可见；完整 Skill 内容只在激活后读取。
- 保留 Skill frontmatter 中的 Tool declaration metadata，Provider 继续只在当前 Session Tool catalog 解析时惰性加载。
- 修改 Session Tool catalog 冲突策略，使 Session Skill Tool 优先于同名全局 Tool，并保持跨 Session 隔离。
- Fork 时复制 Session 配置、canonical history、Session Skill 目录、metadata、Skill binding 和 Session Tool binding metadata；不复制全局 Skill 源、Provider 运行时对象、连接、凭据、执行和交互状态。
- Session 删除时清理对应的私有 Skill 目录、metadata、Skill binding 和 Session Tool binding，不影响全局 Skill 或其他 Session。
- 保留现有安全边界：目录越界和符号链接拒绝、路径不对外暴露、稳定错误码、trace ID、权限检查和安全事件。

## Capabilities

### New Capabilities

- `session-skill-source`: 管理 Session 私有 Skill 的物理目录、metadata、CRUD 生命周期和 Session 归属。
- `skill-metadata-index`: 持久化和查询全局/Session Skill 的安全 metadata，并支持基于 metadata 的 catalog 构建。

### Modified Capabilities

- `headless-skill-registry`: 增加可配置 root、全局 builtin/registered 目录、metadata 索引和源文件与索引的一致性规则。
- `headless-skill-control`: 增加全局/Session Skill CRUD、Runtime Tool、Session 创建入口、幂等和权限契约。
- `headless-skill-invocation`: 按当前 Session 合并全局与私有 Skill 描述，激活后再读取完整内容。
- `session-skill-binding`: 支持 Session 私有 Skill source 与 binding 的恢复、reconcile、创建和删除边界。
- `session-tool-runtime`: 保持 Provider lazy load，并将 Session Skill Tool 的同名冲突优先级置于全局 Tool 之前。
- `headless-session-fork`: Fork 时复制 Session Skill/Tool 状态和私有目录，但不复制全局或运行时状态。
- `headless-session-control`: 创建和删除 Session 时接入初始 Skill 以及私有 Skill 清理。

## Impact

- Core：Skill registration/metadata、Session Skill binding、Session Tool catalog、Session create/fork contracts。
- Application：Skill Registry、Session Skill Runtime、Session Tool Runtime、Runtime composition、Runtime Tool、Fork orchestration。
- Persistence：metadata index、Session Skill source/binding、Session Tool binding 的文件、SQLite 和 PostgreSQL adapters。
- Integrations：Skill root scanning、目录安全校验、原子复制/更新/删除和 digest 计算。
- Server/Protocol/Client：Skill 全局与 Session CRUD、Session 创建参数、Fork 响应和稳定错误契约。
- Docs/tests：Skill 能力文档、API 文档、Registry/Invocation/Tool/Fork/Session lifecycle 测试。

