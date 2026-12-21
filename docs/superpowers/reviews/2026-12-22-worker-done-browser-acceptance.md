# WorkerDone 生命周期浏览器验收记录

## 范围

在 `browser-worker-done-acceptance` Session 中，以 Goal mode 执行一个跨模块、只读的 30 Task 复杂验收任务。Prompt 要求 Plugin 先分析并拆解，Runtime 按最多 8 个并发执行，子任务自动回报，父任务在全部回执前保持活动并自动续跑。

## 真实控制面板结果

- Plugin 生成 30 个 Task 和 30 个 delegation。
- 首批自动启动 8 个子任务，未要求用户再次发送消息。
- 子任务结算后，父任务被自动唤醒并补位下一任务；期间峰值并发保持为 8。
- 最终结果：30/30 settled，failed=0，cancelled/stopped=0，orphans=0，early termination=no。
- 结束前没有把“计划已生成”误判为“任务已完成”；最后一个子任务回执到达后父 Session 才结束。

## 代码稳定性结果

`packages/nexum-application/test/worker-done-stability.test.ts` 已覆盖 30 个 Task × 10 轮、并发上限 8、父恢复消息和无 pending outbox。

## 边界说明

本记录只证明浏览器真实控制面板完成了 1 轮闭环。10 轮浏览器重复尚未在本次验收中执行；不能把应用层 10 轮确定性测试等同于浏览器 10 轮验收。

