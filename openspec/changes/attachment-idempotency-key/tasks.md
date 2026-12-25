# Tasks

## 1. 附件上传幂等键

- [x] 1.1 在 `packages/nexum-surface-adapter` 中为长中文文件名增加回归测试，并使用确定性的固定长度 ASCII 文件名指纹生成附件创建幂等键；验证 `bun test test/default-adapter.test.ts`、适配器类型检查和 OpenSpec 严格校验通过。

## Workflow follow-up

- 完成代码审查、后端幂等性审查、前端上传交互审查和最终验证后归档本变更。
