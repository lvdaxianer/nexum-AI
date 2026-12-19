# Proposal

## Why

当前 Runtime 只把一个模型快照绑定到 Session，而附件解释器会从全局配置动态挑选多模态模型，导致同一 Session 无法稳定回显和审计主 LLM 与附件识别模型的选择。现在需要把模型池、Session 选择和单次运行快照分层，使模型切换只影响下一次运行，并在重启、Recovery 和页面刷新后保持一致。

## What Changes

- **BREAKING** 将 Session 的单一 `modelSnapshot` 扩展为必选 `llm` 与可选 `multimodal` 双模型绑定，并为旧 Session 提供兼容读取。
- 在 Application 层注册 `llm` 与 `multimodal` 两类全局模型池，并配置新 Session 的默认选择。
- 在 Protocol 层公开安全的双模型目录、Session 模型绑定、局部切换请求、模型变更事件和稳定错误语义。
- 在 Core 层引入按角色解析模型的抽象端口；运行开始时冻结完整模型快照，Recovery 复用该快照。
- 让附件处理优先使用 Session 选中的 `multimodal` 模型；未配置时仅在 `llm` 自身支持附件模态时直传，否则返回明确能力错误。
- 增加双模型 Session 更新 API，切换操作在 idle/终态生效、原子保存并保留每次变更审计事件；运行中拒绝切换。
- 更新 Client/Surface 的模型选择协议，支持输入框附近分别切换 LLM 与多模态模型并回显保存状态。

## Capabilities

### New Capabilities

- `session-model-selection`: Session 持久化双模型选择、空闲切换、运行快照和附件模型路由。

### Modified Capabilities

- `headless-session-control`: Session 查询、创建和更新接口增加双模型选择与回显语义。
- `nexum-run-lifecycle`: Run 生命周期冻结并携带实际模型绑定，Recovery 不重新选择模型。
- `provider-model-catalog`: Provider/model catalog 按 `llm` 与 `multimodal` 角色提供安全可选择的模型集合。

## Impact

- 影响 `packages/nexum-protocol`、`packages/nexum-core`、`packages/nexum-application`、`packages/nexum-server`、`packages/nexum-client`、`packages/nexum-surface-adapter` 及相关持久化适配器。
- 影响 Session 公共响应、模型目录、Session 模型更新路由、事件 payload、附件解释端口和运行记录。
- 需要兼容旧 `modelSnapshot` 数据和旧单模型更新接口，并在 Protocol 变更后从 `packages/client` 重新生成 Client。
- 需要增加 Core、Server、Persistence 和 Surface 的 focused tests，并运行根目录 `bun run check` 及受影响 package 的测试。
