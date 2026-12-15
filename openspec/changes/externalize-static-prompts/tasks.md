# Tasks

## 1. 统一资源读取边界

- [x] 1.1 新增 Core 的统一提示词资源读取封装、资源清理和安全兜底，并用失败优先测试覆盖缺失、空文件、trim 和动态占位符替换
- [x] 1.2 将产品上下文、语言策略和全局角色提示词迁移为独立 `.txt` 文件，并验证三种 locale 和默认角色内容保持一致

## 2. 迁移模型操作提示词

- [x] 2.1 将附件解析和 Session 标题提示词迁移为独立资源，并通过 Core/Application 聚焦测试验证模型请求文本保持一致
- [x] 2.2 将 Plan 模式、步骤耗尽和输出续写提示词迁移为独立资源，并验证动态 Session ID、继续语义和历史隔离不回归

## 3. 发布资源和整体验证

- [ ] 3.1 更新发布构建与验证脚本，复制并逐一校验全部提示词资源，验证缺失或内容漂移时失败
- [ ] 3.2 运行 OpenSpec 严格校验、Core/Application/Persistence/Server 聚焦测试、全量 lint/typecheck 和发布构建验证，确认模型注入顺序与公开 API 不变

## Workflow follow-up

- 完成 code-review-spec、计划一致性审计、项目卫生与密钥检查后提交任务。
- 将任务分支合并回 `develop`，验证 ancestry 后清理任务 worktree。
- 完成最终审计并归档 OpenSpec change。
