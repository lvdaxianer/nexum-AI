# Tasks

## 1. Core 压缩策略

- [x] 1.1 在 `nexum-core` 定义模型容量元数据和动态压缩阈值计算契约，先为已知窗口、输出预留、未知窗口、非法窗口和显式覆盖补充 RED 测试，再实现 GREEN；验证 `packages/nexum-core` 相关测试与 `bun run typecheck` 通过。
- [x] 1.2 将 Coding Loop 的自动压缩准入接入动态策略，确保压缩事件先于下一次模型调用且零值仍可关闭自动压缩；验证上下文压缩生命周期测试覆盖成功、失败和强制溢出路径。

## 2. Adapter 与 Catalog 装配

- [x] 2.1 扩展安全 Preset、ModelPort 和官方 Adapter 装配，使可选 `contextWindow` 与 `maxOutputTokens` 在本地传递且不包含凭证；验证 Adapter、Protocol、Integration 和 Provider Catalog 测试通过。
- [x] 2.2 检查旧配置、旧 Session 快照和自定义 Adapter 的兼容回退，确保缺失容量字段时仍使用 3000 token 且不产生远程计数请求；验证回归测试和无网络 estimator 测试通过。

## 3. 多语言上下文压缩文档

- [x] 3.1 新增独立的 `docs/capabilities/context-compaction` 多语言文档，覆盖简体中文、繁體中文、English、日本語、한국어、Español 和 Português（Brasil）的公式、组成、适配器优先级、事件顺序和故障恢复；验证各语言文件结构和链接完整。
- [x] 3.2 在文档索引中链接上下文压缩能力说明，并校对文档与实现中的默认值、比例和回退行为一致；验证文档搜索与 `git diff --check` 通过。

## 4. 集成验证

- [x] 4.1 执行受影响包测试、根目录 `bun run check`、OpenSpec 严格校验和完整差异审计；确认没有新增网络 token 计算请求、公共 HttpApi 未发生不必要的生成文件变更，且既有用户文件未被覆盖。

## Workflow follow-up

- 完成代码审查、逐任务审计和提交后，将任务分支合并回 `develop`。
- 所有任务完成并通过最终审计后，按项目 OpenSpec 流程归档该变更。
