# Design

## Context

现有 `NexumSkillReference` 只有 `id`、`name` 和 mention 范围，Core 将 Global 与当前 Session 的摘要按 ID 合并，因此同名 Session Skill 会覆盖 Global Skill；ChatSurface 的建议列表也会直接丢弃同名 Global 项。Application Registry 的 Session 查询会重新扫描来源，但当前实现没有在 `getFor` 返回前过滤 invalid candidate；同时 Skill 的 `read` 仍可能在摘要校验后抛出原始文件异常。相关行为跨越 Protocol、Server、ChatSurface、Core、Application 和 Client 类型复用。

## Goals / Non-Goals

**Goals:**

- 让结构化 Skill 引用能够表达并保留 `global` / `session` 作用域。
- 让 ChatSurface 同时展示同名的两个作用域，并在候选项中明确标识作用域。
- 让带作用域的显式引用按精确作用域解析，并保持未带作用域旧引用的兼容行为。
- 在 Session Prompt 进入 Skill 激活前刷新 owned source，清理或标记失效绑定。
- 在 Registry 查询和 Skill 内容读取边界防止失效来源泄漏为可读取包或原始异常。
- 为相同 ID 的双作用域解析、删除后恢复、协议校验和 UI 引用传递建立回归覆盖。

**Non-Goals:**

- 不改变普通文本 `@skill` 的激活规则。
- 不改变 Skill 源目录的删除、复制或受控根目录策略。
- 不把旧客户端未提供 namespace 的引用视为协议错误。
- 不引入新的持久化字段；Session binding 仍只保存已有的 Skill ID、digest、状态和时间。

## Decisions

### 1. 作用域字段采用可选 `namespace`

在 Protocol 与 Core 的 `NexumSkillReference` 增加可选 `namespace?: "global" | "session"`。ChatSurface 从被选 Skill 摘要复制该字段，Server 在 HTTP 边界只接受这两个值并原样透传。字段保持可选，以兼容历史 SDK、持久化消息和非 UI 调用方。

带 namespace 的引用按 `(namespace, id)` 查询；无 namespace 的引用继续使用当前 Session 优先的兼容合并规则。这样新 UI 的 Global 选择不会再被同名 Session 覆盖，旧调用方不会发生突然的协议拒绝。

备选方案是始终让 Global 优先，但会破坏已有 Session Skill 的选择；或在删除命令中绕过 Skill 激活，但只能覆盖单一场景，无法修复其他显式 Skill 操作。

### 2. Registry 在 owned 查询时拒绝 invalid candidate

`getOwned` 扫描 metadata.path 后检查 candidate.status；只有 `ready` candidate 才返回可读取包，否则返回 `undefined`。Session runtime 在 `reconcile` 开始时调用 `refreshFor`，让不存在的 managed 目录被移除、存在但 invalid 的目录写回 invalid 状态，随后 binding 变为 unavailable。

该组合保留 Registry 的现有 refresh 语义：刷新负责收敛持久化元数据，查询负责最后一道一致性保护。查询阶段不删除源目录，也不把短暂的文件缺失转换成全局注册表故障。

### 3. Skill.read 作为异常归一化边界

Core 在已通过摘要和权限后读取 `SKILL.md` 的位置捕获读取失败，统一抛出 `NexumSkillInvocationError("skill_not_ready", ...)`。错误消息只包含 Skill ID 和可操作的不可用语义，不包含绝对路径、底层异常文本或宿主环境信息。

这道边界仍然需要存在，即使 Registry 已检查 status，因为文件可能在 scan 与 read 之间被删除。Session 自动恢复会跳过该错误；显式引用则返回稳定失败，不进入模型调用。

### 4. Client 类型直接复用 Protocol

Protocol 变更完成后核对 `packages/nexum-client`；本仓库该包直接 re-export Protocol 类型且没有生成脚本，不直接编辑生成文件。Server 的运行时校验测试覆盖非法 namespace，ChatSurface 和 Core 测试覆盖作用域字段的端到端传递。

## Risks / Trade-offs

- **[旧调用方仍可能触发同名覆盖]** → 旧引用没有作用域信息，只能继续兼容旧规则；所有当前 UI 生成的引用都强制携带摘要中的 namespace，并在公共文档中说明新字段。
- **[刷新增加 Prompt admission 的文件扫描]** → 仅当 Session 存在持久化 binding 时刷新；没有 Session Skill 的请求不增加扫描。
- **[文件在扫描后立即失效]** → Core 的读取边界再次归一化异常，保证不会回退到通用未处理错误。
- **[Protocol 类型漂移]** → `packages/nexum-client` 直接 re-export Protocol 类型；将其 typecheck/test 作为任务验收，禁止引入或手改不存在的生成 Client 文件。

## Migration Plan

1. 先发布兼容的可选 `namespace` 字段和运行时解析/刷新修复。
2. 更新 ChatSurface，使新发送的结构化引用带 namespace；历史消息和旧 SDK 继续按兼容规则处理。
3. 运行生成器更新 Client 类型，并通过 focused、package-level 和 root checks。
4. 若需回滚，只回滚 UI 的 namespace 发送和 Core 的精确解析逻辑；可选字段不影响旧请求格式，Registry 的 invalid 保护仍可独立保留。

## Open Questions

无。上述选择不依赖未决的产品行为；旧引用的兼容规则已明确保留当前 Session 优先语义。
