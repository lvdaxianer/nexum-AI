# Tasks

## 1. Default routing

- [x] 1.1 修改默认 Workbench Plugin Registry，移除需求编排插件的自动注册和自动执行列表，并让配置测试验证默认列表为空、插件不被默认加载；验证 `cd packages/nexum-test && bun test test/plugin-config.test.ts` 通过。
- [x] 1.2 运行受影响包的类型检查和仓库级检查，确认 Goal 模式与显式需求编排插件测试仍通过；验证 `cd packages/nexum-test && bun typecheck` 以及根目录 `bun run check` 通过。

## Workflow follow-up

- 完成代码审查和工作流 Gate 后归档该 OpenSpec change。
