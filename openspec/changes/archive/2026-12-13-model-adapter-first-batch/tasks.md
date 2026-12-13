# Tasks

## 1. Official profiles

- [x] 1.1 在官方 Provider profile 中加入 Qwen、GLM、MiniMax、Mistral、Gemini 及第一批模型 preset；先让 Registry 测试因缺少新条目失败，再实现并验证通过。
- [x] 1.2 扩展官方 Adapter/Provider Catalog 测试，验证 Provider 数量、preset 数量、模型类型、模态、能力、协议和 credentialRef 边界。

## 2. Documentation and release surface

- [x] 2.1 更新中英文模型适配器文档、Provider/model 矩阵和协议说明，验证文档示例与 profile 数据一致。
- [x] 2.2 验证现有 `nexum-ai/integrations/model-adapters/*` 发布入口仍包含新增 profile，并通过仓库外 consumer 导入检查。

## 3. Integration verification

- [x] 3.1 运行集成包测试、typecheck、文档校验、OpenSpec strict、发布包构建与发布验证，记录结果后完成提交、合并和归档。

## Workflow follow-up

- 完成代码审查、计划一致性审计和 per-task audit 后再标记任务完成。
- 合并到 `develop` 后归档本 change，并确认原 checkout 的用户改动已恢复。
