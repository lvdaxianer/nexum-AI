# Tasks

## 1. 适配器参数与多语言文档同步

- [x] 1.1 以实现源为事实基线，完成七种语言模型适配器详细文档、七种语言 Integrations README 和七种语言根 README 的参数与导航同步；覆盖 `contextWindow`、`maxOutputTokens`、Messages `maxTokens`/`max_tokens`、50 个官方 preset 容量、语言链接和功能对照，并通过 `bun run verify:docs`、容量/preset 对照脚本、README 链接检查和 `git diff --check`。

## Workflow follow-up

- 该任务为文档-only 变更，采用主代理直接执行；不派发子代理的原因是七种语言共享同一组 Markdown 文件与数据表，集中修改可减少翻译和表格漂移。
- 完成审核后标记任务、提交并合并回 `develop`。
- 归档 `adapter-docs-alignment` OpenSpec 变更并验证集成分支包含全部文档更新。
