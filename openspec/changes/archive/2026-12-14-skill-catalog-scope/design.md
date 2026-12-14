# Design

## Context

当前 `NexumSkillInvocationPort` 已经能够根据结构化引用加载完整 `SKILL.md`，也接收由 Application reconcile 后的 Session Skill binding。现有实现把 enabled binding 直接转换为 Session 来源的完整 Skill attachment，因此每个已启用 Skill 都会自动进入模型上下文。Skill Registry 已经在 metadata 中保存 `id`、`name`、`description`、作用域、状态和 digest，适合构建轻量 catalog；模型请求的临时 system message 也不会写入 canonical history。

## Goals / Non-Goals

**Goals:**

- 在每个模型请求中向模型提供当前 Session 可见的 Global/Session Skill 描述。
- 让 Session binding 只控制 Session-owned Skill 的可见范围，不再触发完整 Skill 指令或 Provider Tool 的自动激活。
- 保持显式结构化 `@skill` 的 namespace 解析、权限、完整 `SKILL.md` 注入、digest 和 Tool declaration 行为。
- 复用已有临时 system message 和 metadata 查询边界，避免新增公共 API。
- 用测试证明未选 Skill 不读取源文件，且不同 Session 之间的候选描述隔离。

**Non-Goals:**

- 不实现关键词、规则或额外模型调用形式的 Skill 自动路由。
- 不让模型在同一轮请求中动态改变已经组装好的上下文；模型的选择由其看到的 catalog 和现有调用机制决定。
- 不改变 Skill Registry、Session binding Persistence、Tool Provider 或 HTTP/Protocol 契约。
- 不把完整 Skill 源文本、references 或 scripts 放入 catalog。

## Decisions

### 1. 在 Invocation 边界构建 catalog

`resolveSkillPrompt` 先从 Registry 读取 metadata 摘要，再构造一个稳定 `sourceID` 的临时 system message。Global catalog 使用所有 ready Global Skill；Session catalog 只从当前 Session 的 enabled binding 中选取 ready Session Skill。其他 Session 的 metadata 不参与查询。这个边界复用现有 `sessionSkills` 输入，避免 Core 重新访问 Persistence。

备选方案是在 Application 中单独增加 catalog port。该方案会重复 Registry 可见性和 reconcile 逻辑，并扩大跨层接口；本次只需在已有 Invocation 输出中增加临时消息，因此不采用。

### 2. 同名 Skill 采用 Session 覆盖

构建 catalog 时按 `(namespace, id)` 识别 Skill；同一 Session 中同 ID 的 Session Skill 覆盖 Global Skill，并在 catalog entry 中保留 `namespace`。显式引用仍使用已有 namespace 规则：带 namespace 时精确解析，缺省时保留 Session-first 兼容行为。

备选方案是同时展示两个同名条目。虽然信息更完整，但会让模型面对相同 `@id` 的两个候选，和现有 Session-first 语义不一致，因此不采用。

### 3. Catalog 与完整激活使用不同 system message

Catalog 使用 `skill:catalog` 作为临时来源，内容只序列化安全字段 `id`、`name`、`description` 和 `namespace`，并以明确的 catalog 包裹标记告知模型这些是 Skill 元数据。完整 Skill 继续使用 `skill:<id>` 来源，并只由显式结构化引用产生。两者独立去重，catalog 不产生 `skill.activated` 事件。

不把 catalog 伪装成 `skill:<id>`，因为这样会让上下文去重和事件语义误把“可见描述”当成“已激活指令”。

### 4. Session binding 不再参与自动 attachment

`sessionSkills` 仍用于过滤 Session catalog 和 reconcile 状态，但不再遍历 binding 调用 `activateSkill`。因此 Session Skill 仍可在下一轮请求看到描述；只有 caller 提供结构化 reference 时，才进行权限、源读取、attachment、Tool declarations 和激活事件。

已有 Session Tool binding 只在显式 Skill activation 产生声明后建立；本次不主动清除持久化历史 binding，`SessionToolRuntime` 继续按当前 enabled binding 和已有 metadata reconcile，避免引入不必要的数据迁移。

### 5. 保持结构化引用为唯一显式激活输入

普通文本中的 `@skill` 仍不会被 Core Invocation 解析。页面或其他调用方若要显式激活，必须提交现有 `NexumSkillReference`；模型看到 catalog 后是否在后续输出中使用某个 Skill，不由 Runtime 追加关键词判断或隐式读取源文件。

## Risks / Trade-offs

- **[Risk]** 每个请求都会增加 Skill description 的上下文开销。→ 只发送 metadata 的 `id/name/description/namespace`，并用 Session binding 限制 Session 私有候选范围；不发送完整源文本。
- **[Risk]** description 是 Skill 来源提供的非模型可信文本，可能包含误导性内容。→ 以 JSON catalog 数据包裹并标明其为 metadata；完整指令仍需显式激活和既有权限控制。
- **[Risk]** 旧测试和文档把 enabled binding 视为自动完整激活。→ 先更新失败测试和 OpenSpec delta，再修改实现，并运行 Core/Application 定向测试及完整 `bun run check`。
- **[Risk]** 同名 Global/Session Skill 可能造成用户对可见条目的疑惑。→ Session 覆盖 Global，并在 catalog 中保留 namespace；显式 namespace 继续支持精确选择。

## Migration Plan

1. 发布 Core Invocation 的 catalog 行为；已有 binding 数据无需迁移，仍按原 metadata/status reconcile。
2. 对未显式选择的 enabled Skill，下一次请求只显示 description；对显式 `@skill`，继续执行现有权限和完整指令流程。
3. 如果需要回滚，只需恢复 Session binding 的自动 attachment 逻辑；不需要改动 Persistence schema 或历史消息。
