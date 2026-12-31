# Tasks

## 1. Core 批处理调度器

- [x] 1.1 完成 Core 批处理调度器：定义策略/工作项/结果契约，先写 RED 测试，再实现有序多批次执行、时间与 admission budget、失败重试/隔离、错误截断、AbortSignal 传递和 `completed/partial/failed` 汇总；运行 focused test、Browser Controller 相关测试和包级检查。

## 2. Application 独立 URL 巡检工具

- [x] 2.1 完成 Application 独立 URL 巡检工具：扩展 Protocol 契约，先写 RED 测试，再接入 Core 调度器，按 URL 顺序执行导航与观察，完成能力门控、失败隔离、取消/重试安全、URL 边界与单步工具回归；运行 Protocol/Application focused test、Core 回归和根级检查。

## 3. 集成审计与文档

- [ ] 3.1 更新 Browser Runtime 文档，说明 Core 调度器、默认预算、失败结果和状态型操作边界，并验证示例 JSON 可被工具定义接受。
- [ ] 3.2 运行相关包测试、Protocol 测试、Application 测试和根级 `bun run check`，记录并修复本 change 引入的失败。
- [ ] 3.3 执行 OpenSpec 严格校验、计划一致性审计、代码审查和最终浏览器工具契约审计，确认所有需求与场景都有实现和测试证据。

## Workflow follow-up

- 通过每个任务的 RED/GREEN、审查和 per-task audit 后，将任务分支逐项合并回 `develop`。
- 所有任务完成并通过最终审计后归档 `browser-batch-scheduler` OpenSpec change。
