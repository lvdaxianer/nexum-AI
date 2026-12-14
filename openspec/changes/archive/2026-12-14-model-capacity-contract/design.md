# Design

## Context

当前 `NexumModelPreset` 和 ModelPort 已能携带可选的 `contextWindow`/`maxOutputTokens`，但配置输入、持久化模型定义、HTTP 请求和自定义 UI 没有完整字段；压缩策略在缺少容量时回退到 8K，导致旧模型和自定义模型重复压缩。官方 preset 也没有把已核实的容量资料绑定到统一入口。

## Goals / Non-Goals

**Goals:**

- 用一份协议中立的容量契约贯穿 Core、Persistence、Server、Integrations、Catalog、Snapshot 和 UI。
- 用户可达的自定义模型新建/更新必须有完整容量；官方 preset 可只提供已核实字段，旧 Persistence 记录允许在修复前缺失。
- 保持发送前计算同步、本地、无远程 token 计数请求。
- 让已知模型的压缩阈值和输出预算都基于真实容量，并避免摘要后立刻重复压缩。

**Non-Goals:**

- 不实现 Provider 私有 tokenizer，也不调用 `count_tokens`/`countTokens` HTTP API。
- 不修改现有思考动画或增加新的压缩动画。
- 不重构现有模型协议序列化器；本次只消费和传递容量元数据。

## Decisions

### 1. 在 Core 定义容量不变量

`contextWindow` 和 `maxOutputTokens` 在公共类型中保持可选，以允许官方资料不完整；在用户可达的自定义配置入口则由 `validateNexumModelCapacity` 强制为正整数，且 `maxOutputTokens <= contextWindow`。Persistence 对已提供字段复用相同校验，并保留 legacy 缺失字段读取兼容。

### 2. 新配置严格、旧文件只读兼容

Server 的 `update`/`upsert` 对新传入的自定义模型严格要求容量；Persistence 的 v1/v2 已有文件记录在读取时保留 legacy 缺失字段，避免升级导致整个配置存储无法加载。用户通过公共入口再次保存时必须补齐容量。选择此策略而不是启动即失败，是为了让用户能打开 UI 并完成修复。

### 3. 官方数据采用证据驱动的可选字段

只把官方文档明确给出的上下文窗口和最大输出写入 preset。资料只公开上下文窗口的模型不填最大输出，运行时按剩余上下文计算。选择保守缺失而不是套用 128K/1M 等猜测值，是为了避免把错误上限发送给上游。

### 4. 输出预算统一取最小值

Core 暴露纯数值函数，计算 `min(providerMaxOutput ?? remainingContext, remainingContext, 128K)`，其中 `remainingContext = max(1, contextWindow - inputTokens - safetyReserve)`。选择在 Core 计算而不是各协议适配器分别计算，是为了保证 Chat Completions、Messages、Responses 一致；协议差异仍由各适配器决定如何把预算映射到请求字段。

### 5. 压缩阈值使用 80% 和 8K 下限

已知窗口先扣除显式最大输出，缺失时预留 20%，再取有效容量的 80%；阈值至少为 8K 且不超过有效容量。未知窗口使用 8K fallback。选择 80% 是为了给长对话更多空间，8K 下限用于避免摘要略大于 8K 时每轮都触发；显式 `compactionThreshold` 仍优先，零值仍表示关闭主动压缩。

### 6. 通过最近压缩 watermark 处理摘要过大

在同一次 Coding Loop 中记录最近一次成功压缩的消息边界/估算，下一次准入若只是同一摘要仍超过阈值，不再次调用 compaction；新增用户消息、工具结果或 force recovery 会清除该豁免。选择本地状态而不是放宽全局阈值，是为了不牺牲真正增长后的压缩能力。

## Risks / Trade-offs

- [Risk] 官方文档变化会使静态容量过期 → 保留更新时间/来源注释，目录不伪造未知值，并让用户自定义配置覆盖 preset。
- [Risk] legacy 配置在修复前仍没有容量 → 运行时继续使用安全 fallback，并在 UI 中显示容量缺失，保存时强制补齐。
- [Risk] 估算值可能不是 Provider 精确 tokenizer → 不把 heuristic 当 exact，输出预算和压缩阈值都保守留余量，绝不为计数发起远程请求。
- [Risk] 公共 Protocol 改动造成 Client 类型不同步 → 仓库实际客户端包为 `packages/nexum-client`，没有生成脚本；已通过根目录 `bun run check` 验证其直接引用 Protocol 类型。

## Migration Plan

1. 先发布兼容读取和可选响应字段，再发布 UI/Server 的新自定义容量必填校验。
2. 内置 preset 先绑定已核实数值；没有证据的字段保持缺失。
3. 用户打开旧自定义模型时保留可编辑状态；下一次保存必须输入容量。
4. 若线上出现错误拒绝，可回滚 Server/Core 代码；旧配置文件仍可被旧版本读取。

## Open Questions

无。全局输出安全上限、80% 比例、8K fallback 和 legacy 策略已由当前需求确定。
