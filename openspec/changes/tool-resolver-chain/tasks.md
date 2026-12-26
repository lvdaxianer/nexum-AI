# Tasks

## 1. Resolver Chain 与公开包契约

- [x] 1.1 在 Core 实现 Resolve Context、Resolver、Contribution 和确定性 Resolver Chain，并验证匹配、空结果、重复名称、Session 隔离和缺少 Executor 的行为通过单元测试
- [x] 1.2 将 Core 的动态 Catalog 接入每次模型请求前的现有 Session Tool Runtime，并验证基础工具不受影响且 Resolver 返回的工具可执行
- [x] 1.3 在 Function Calling 中实现 CSV、Document/PDF、Spreadsheet/XLSX 的 Resolver Factory 适配与稳定 subpath exports，并验证导入不产生副作用、显式注册后才可解析
- [x] 1.4 在 Application 中完成内置 Resolver 与外部 Resolver 的组装入口，保留显式注册和 Session 隔离，并验证现有 Function Calling 与测试默认注入行为没有回归
- [x] 1.5 运行 `openspec validate tool-resolver-chain --strict`、受影响包测试、`bun run check`、`bun run verify:nexum` 和 `bun run verify:docs`，记录结果并完成代码审查

## Workflow follow-up

- 完成所有验证后将该 change 归档，并确认合并后的 `develop` 包含任务提交。
