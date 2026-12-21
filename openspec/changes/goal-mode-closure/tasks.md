# Tasks

## 1. Settlement drain regression

- [x] 1.1 在 Application/Core 现有 runtime 测试中增加 8 个子代理近同时终态的回归用例，断言每条 settlement 最终被处理且不会遗留 pending；先运行 focused test 记录 RED 结果。
- [x] 1.2 将父 Session settlement 处理改为串行、可重入的 drain，并保留失败后的 pending/blocked 状态；运行新增回归用例与既有 subagent settlement 测试确认 GREEN。

## 2. Goal mode execution contract

- [x] 2.1 增加目标模式临时 system context 的测试，断言 goal mode 注入持续执行约束、普通模式不注入且不污染 canonical history。
- [x] 2.2 实现目标模式上下文注入和 continuation 重新扫描语义，保证阶段总结、部分子代理完成或等待状态不会被当作目标终点；父本轮 execution 可先结束，子代理结算自动唤醒父 Session；运行 Core/Application focused tests 验证。

## 3. Integration verification

- [x] 3.1 运行受影响 package 的完整 typecheck/test、OpenSpec strict validation 和根目录 `bun run check`，记录所有命令输出。
- [ ] 3.2 通过控制浏览器执行一个复杂跨模块任务，要求模型拆分并完成 30 个真实子代理；重复 10 轮并核对每轮的子代理终态、父 Session 终态和无提前结束。
- [ ] 3.3 完成 code review、工作流审计、提交任务分支，并将经验证的提交以 `--no-ff` 合并到 `multilingual-docs`；验证两个工作区均 clean 且合并提交可追溯。

## Workflow follow-up

- 归档 `goal-mode-closure` OpenSpec change，并验证归档后的主 spec 与实现一致。
