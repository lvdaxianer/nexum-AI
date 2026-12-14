# Design

## Context

See `proposal.md` for the motivation. 当前 Core 已经在每次模型步骤前使用本地 estimator 计算完整 Prompt，并在 `NexumCodingLoopOptions.compactionThreshold` 未设置时使用固定 3000 token。模型 Preset 和 Catalog 已有 `contextWindow` 的领域描述，但运行时 ModelPort、Preset 与配置组合尚未把它们连到压缩准入策略。

## Goals / Non-Goals

**Goals:**

- 让压缩阈值由协议中立的模型容量元数据驱动。
- 保留显式阈值配置和旧 Adapter 的兼容回退。
- 让每次策略计算保持同步、本地、可测试，并不增加远程请求。
- 通过独立多语言文档解释公式、估算范围、事件顺序和调优方式。

**Non-Goals:**

- 不实现 Provider 官方 tokenizer，也不通过 Provider token API 校准压缩准入。
- 不改变已有 `context.compaction.*` 事件名称、失败语义或 ChatSurface 动画。
- 不在本次变更中自动探测未知模型的真实上下文窗口。

## Decisions

### 1. 将容量作为可选的安全模型元数据

在 `ModelPort` 和 `NexumModelPreset` 提供可选 `contextWindow` 与 `maxOutputTokens`。适配器可以发布已验证值，旧适配器缺失时由 Core 回退。选择可选字段而不是强制字段，是为了兼容已有自定义 Adapter 和旧 Session 快照。

备选方案是要求所有 Adapter 实现一个“查询模型能力”的网络接口；该方案会引入启动延迟、凭证依赖和不可重复的外部状态，与本项目禁止远程 token 计算的约束冲突。

### 2. 使用有效窗口比例计算默认阈值

Core 先计算 `effectiveContext = contextWindow - outputReserve`。有合法 `maxOutputTokens` 时直接使用它，否则预留上下文窗口的 20%；再使用 `floor(effectiveContext * 0.6)`，并将结果下限限制为 3000 且不超过有效窗口。这样既给模型输出留出空间，也避免 16K/32K 模型过早压缩。

未知或非法窗口不参与计算，直接使用 3000 token fallback。显式正数 `compactionThreshold` 仍优先于自动策略，零值继续表示关闭自动压缩。

备选方案是固定所有模型为 3000 或固定为 6000；前者会造成大窗口模型频繁压缩，后者会让小窗口模型缺少安全空间，均不适合作为协议标准。

### 3. 只在模型端口暴露运行时需要的元数据

`ModelPort` 只暴露数值容量字段，不携带 Provider SDK 类型、凭证或原始配置。Catalog 和 Preset 复用同一组安全字段；Core 不重新请求 Catalog，也不在循环中调用远程服务。

### 4. 文档按能力独立维护多语言版本

新增 `docs/capabilities/context-compaction.md` 及同目录已有语言后缀版本，所有版本围绕同一结构说明：目标、估算组成、阈值公式、适配器优先级、事件生命周期、故障恢复和示例。英文版作为术语基线，其它语言保持结构和示例一致。

## Risks / Trade-offs

- [模型窗口元数据缺失] → 使用 3000 token 回退，并在文档中说明适配器可补充已验证容量。
- [估算值与 Provider 实际 tokenizer 有偏差] → 使用 conservative 本地估算，并保留 `context_overflow` 强制压缩路径。
- [输出预留过大导致压缩偏早] → 支持合法 `maxOutputTokens` 覆盖默认 20% 预留，并允许显式阈值配置。
- [多语言文档漂移] → 所有版本固定相同章节和公式，验证阶段检查语言文件齐全和关键术语一致。

## Migration Plan

1. 先扩展协议中立的可选容量字段和 Core 策略函数，并添加单元测试。
2. 让 Integration Adapter 在创建 ModelPort 时传递 Preset 的容量字段；未配置字段的 Adapter 自动使用 3000 fallback。
3. 补充多语言能力文档并在 README 能力索引中链接中文基线文档。
4. 运行受影响包测试、完整类型检查、OpenSpec 严格校验和文档一致性检查。

回滚时移除自动阈值解析并继续使用原固定 3000；可选字段不会破坏旧配置和旧快照，因此不需要数据迁移。

## Open Questions

无。官方 Provider 的具体上下文窗口数值继续由各 Adapter 在有可靠本地元数据时逐步补充，不影响本次策略契约。
