# Tasks

## 1. 测试先行

- [x] 1.1 在 `packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts` 增加短提示词跳过编排、12 字符边界和复杂度/风险信号覆盖的行为测试，并运行该文件确认测试因快速通道尚未实现而按预期失败。

## 2. 快速通道实现

- [x] 2.1 在需求编排 Loop Hook 调用模型前实现基于 `input.text` 的 12 字符阈值与信号判断，命中时返回 `undefined`，并运行需求编排测试确认新增和既有测试全部通过。

## 3. 集成验证

- [x] 3.1 完成 OpenSpec 校验、需求编排包类型检查和根目录 `bun run check`，确认规格、实现和测试一致且没有引入类型或全局检查回归。

## Workflow follow-up

- 完成代码审查、后端可靠性检查、计划一致性审计和每任务审计。
- 提交带有 OpenSpec 追溯 Footer 的 Conventional Commit。
- 将任务分支合并回 `develop`，验证集成分支祖先关系后清理任务工作树。
- 归档 OpenSpec change 并复核最终集成状态。
