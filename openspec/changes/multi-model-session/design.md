# Design

## Context

当前 Core 的 `NexumCodingLoopOptions` 接收单个 `ModelPort`，SessionRecord 保存单个 `modelSnapshot`，Application 的附件解释器则从全局配置动态选择任意可用的多模态模型。现有 `NexumModelSnapshotPort` 已能捕获和校验不含凭据的模型快照，Session Service 也已经按 Session 串行化模型切换，但这些能力还没有表达模型角色和双模型运行边界。

本设计遵循现有依赖方向：Protocol 只承载安全公共 DTO，Core 定义模型运行时抽象，Application 组合具体模型池和适配器，Server 负责 HTTP 映射；实现不得让 Core 依赖 Provider SDK 或 Application 配置结构。

## Goals / Non-Goals

**Goals:**

- 在 Application 实例化时注册两个全局模型池：必选 `llm` 和可选 `multimodal`。
- 让 Session 持久化最后一次成功的双模型选择，并在查询、刷新和重新连接时回显。
- 让每次 Run 冻结一份完整模型快照，Recovery 使用原快照而不是当前默认模型。
- 让附件解释路径严格使用 Session 选择的多模态模型，避免全局动态挑选造成不可审计行为。
- 保持公共模型元数据无凭据、协议中立，并为旧单模型 Session/API 提供兼容读取。
- 为模型更新提供原子、可验证、可观察的状态变更和稳定错误。

**Non-Goals:**

- 不支持运行中切换模型；切换只在下一次 Run 边界生效。
- 不在一次 Prompt 中让用户临时覆盖 Session 模型选择。
- 不改变 Provider 线协议、工具语义、消息格式或模型重试策略。
- 不让多模态模型直接成为最终回答模型；它负责附件理解，最终回答仍由 `llm` 生成。具备视觉能力的 `llm` 可在没有辅助模型时直接接收附件。
- 不在本变更中实现跨 Runtime 的模型池同步或远程模型发现。

## Decisions

### 1. Application 使用双模型池，Session 只保存选中的安全快照

Application 新增模型池组合配置：

```ts
type NexumApplicationModelCatalog = {
  readonly llm: readonly NexumApplicationModel[]
  readonly multimodal: readonly NexumApplicationModel[]
  readonly defaults: {
    readonly llm: string
    readonly multimodal?: string
  }
}
```

每个池项包含稳定 `modelID`、安全 `NexumModelDefinition` 和创建 `ModelPort` 的能力。`llm` 池必须非空；一个同时支持文本生成和视觉输入的模型可以出现在两个池中。Application 在启动时校验池内 ID 和默认值，具体凭据只保留在 Application/Integration 边界。

SessionRecord 不保存整个模型池，而保存：

```ts
type NexumSessionModelBindings = {
  readonly llm: NexumModelSnapshot
  readonly multimodal?: NexumModelSnapshot
}
```

快照中的 `modelID`、能力、模态、容量和 `configDigest` 用于回显、不可用诊断和恢复一致性；凭据、Authorization header 和原始配置不得持久化。

选择这一结构而不是把池列表复制到每个 Session，是为了避免 Session 记录膨胀，并让“全局可选模型”和“用户最后选择”保持清晰边界。

### 2. Core 通过角色感知的运行时端口解析模型

Core 新增角色感知的抽象端口：

```ts
interface NexumModelRuntimePort {
  readonly resolve: (input: {
    readonly role: "llm" | "multimodal"
    readonly snapshot: NexumModelSnapshot
  }) => Promise<ModelPort>
}
```

Application 用双模型池实现该端口。Core 不调用配置 Store，也不扫描全局模型列表。模型快照校验端口继续负责判断配置 digest、adapter、protocol、kind 和容量元数据是否仍匹配；解析失败时不得 fallback 到默认模型。

`NexumCodingLoopOptions` 由固定 `model` 逐步迁移到 `modelRuntime`。兼容期内，旧的固定模型路径只用于没有 Session 模型快照的旧调用；新建或已迁移 Session 必须走快照解析。这样 Core 的主循环仍然只看到 `ModelPort`，但模型实例的选择发生在运行边界。

### 3. Session 选择在运行 admission 时冻结

Prompt/Continue/Recovery 在进入 Coding Loop 后读取 Session 的 `modelBindings`，创建 `NexumRunModelSnapshot` 并写入执行记录：

```ts
type NexumRunModelSnapshot = {
  readonly llm: NexumModelSnapshot
  readonly multimodal?: NexumModelSnapshot
}
```

后续每个模型步骤从该 Run 快照解析 `llm`；只有附件存在时才解析 `multimodal`。Session 模型更新复用现有按 Session 串行队列，并要求状态不是 `running`。已开始的 Run 不读取更新后的 Session 绑定；Recovery 从执行记录恢复同一快照。

### 4. 附件解释器接收已解析的角色模型

现有 `createNexumConfiguredAttachmentInterpreter` 会扫描配置并自动选择任意 vision 模型，这会绕过 Session 选择。改造后，Core 在准备 Prompt 时按以下顺序工作：

1. 没有附件时不解析多模态模型。
2. 有附件且 Run 快照有 `multimodal` 时，用 `modelRuntime.resolve({ role: "multimodal", snapshot })` 得到解释模型。
3. 没有辅助绑定时，检查 Run 的 `llm` 快照是否支持所需附件模态；支持则直接把附件交给 LLM。
4. 两者都不支持时抛出 `NEXUM_MULTIMODAL_UNSUPPORTED`，不写入伪造摘要、不静默切换模型。

附件解释结果继续只把脱敏摘要写入 canonical history；原始附件只在本次短生命周期内传递。

### 5. Protocol 使用安全 DTO 和局部更新 API

Protocol 增加 `NexumModelRole`、双模型目录/绑定和更新请求类型。模型目录保留现有 Provider 维度，并增加每个模型的角色成员关系；客户端可按角色得到两个选择列表，不需要知道 Provider SDK。

Session 模型更新使用 REST partial update：

```http
PATCH /api/nexum/session/{sessionID}/models
```

请求体：

```json
{
  "llm": "model-a",
  "multimodal": "vision-a"
}
```

`multimodal: null` 清除辅助模型；请求只传需要变化的角色。Server 先读取当前绑定，再捕获和校验合并后的完整绑定，最后通过一个 Session Service 操作保存，任何角色失败都不保存部分结果。旧 `PUT /api/nexum/session/{sessionID}/model` 作为 deprecated alias，只更新 `llm`。

### 6. 事件兼容地记录双模型变化

继续使用 `session.model.changed` 事件，新增 `previous`、`current` 和 `changedRoles` 字段，同时在兼容窗口保留 `previousModelID`/`modelID` 字段给旧客户端。事件只发布安全的模型 ID、角色、kind 和 `configDigest`，不带凭据。

`run.started`、`run.usage` 和 `run.settled` 增加实际模型角色与 `configDigest` 摘要；同一次 Run 的重放必须保持这些字段不变。

### 7. 向后兼容与迁移

- 读取旧 Session 时，将旧 `modelSnapshot` 视为 `modelBindings.llm`，多模态为空。
- 新 Session 使用 Application 默认 LLM；只有配置了多模态默认值时才绑定辅助模型。
- Session Service 的旧 `setModelSnapshot` 兼容包装到只更新 `llm` 的双模型操作。
- 旧 API 继续返回旧字段一段兼容窗口；新客户端使用 `modelBindings`。
- Runtime 重启后不根据当前默认模型覆盖已有 Session；旧 Session 若没有模型快照，首次执行时才按兼容规则捕获默认 LLM，并立即持久化。
- 回滚时保留新增字段并继续读取旧字段；不得删除已经保存的双模型绑定或 Run 快照。

### 8. Verification strategy

- Protocol tests 验证角色、目录、绑定、事件和错误类型的公共契约。
- Core tests 验证 Session 持久化、原子局部更新、运行冻结、Recovery、附件路由和不可用模型不 fallback。
- Application/Integration tests 验证两个模型池的构建、同一模型出现在两个池、显式 snapshot 解析和凭据隔离。
- Persistence tests 验证 Memory/File/SQLite/Postgres 旧记录迁移和双绑定 round-trip。
- Server tests 验证 PATCH 路由、旧 alias、409 冲突、稳定错误、事件 payload 和 Session 回显。
- Surface tests 验证输入框附近两个独立模型 chip、pending/成功/失败状态和重连后的回显。
- 运行受影响 package 的 focused tests、`bun run check`，并完成 OpenSpec strict validation。

## Risks / Trade-offs

- [Risk] 旧 Session 只保存单模型快照 → 读取时映射为 `llm`，首次兼容执行后持久化新结构，并覆盖旧数据的 round-trip 测试。
- [Risk] 全局模型配置在 Session 运行期间变化 → Run 使用 `configDigest` 冻结快照；digest 不匹配时返回不可用错误，不静默 fallback。
- [Risk] 两个模型池出现重复 ID 或同一模型角色能力不匹配 → Application 启动和 Session 更新时分别校验角色能力与唯一性。
- [Risk] 模型切换请求与 Prompt 并发 → 复用 Session 串行队列；更新操作在完整绑定校验成功后一次性保存。
- [Risk] 附件解释器继续使用全局默认模型 → 删除动态扫描路径，测试要求解释调用携带 Session Run 的 `multimodal` snapshot。
- [Risk] 公共事件携带敏感配置 → 统一通过安全 public model ref 构造事件，测试禁止 credential、Authorization 和 raw config 出现。

## Migration Plan

1. 先扩展 Protocol/Core 类型和兼容 normalizer，不改变旧 Session 的读取结果。
2. Application 注册双模型池并保留旧固定 `ModelPort` 兼容路径。
3. Persistence 保存双模型绑定和 Run snapshot，验证各适配器旧数据迁移。
4. Server 发布双模型目录、Session 查询字段和 PATCH 更新路由，同时保留旧 `/model` alias。
5. Client/Surface 切换到双 chip，并验证切换成功、失败、刷新和事件重放状态。
6. 运行全量检查和真实适配器集成测试后，再移除旧路径中的全局动态多模态选择。

回滚时只关闭新路由/客户端调用，保留新增字段和事件数据；旧代码继续通过 `modelSnapshot` 读取 `llm` 绑定，不删除任何模型或执行记录。

## Open Questions

无。模型池范围、Session 持久化、运行冻结、附件路由、接口方法和兼容策略已在设计与规格中固定。
