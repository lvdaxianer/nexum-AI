# Spec Delta

## Purpose

为 Nexum 建立多 Workspace、多 Session Agent Runtime 的性能回归门禁，确保事件、订阅、唤醒和常驻内存随并发增长保持在可测且可解释的范围内。

## ADDED Requirements

### Requirement: Fleet tests SHALL use a reproducible synthetic workload

Fleet 性能测试 SHALL 能创建固定数量的活跃 Workspace/Session、模拟 Agent 事件和完成唤醒，并记录 workload 配置和运行版本。

#### Scenario: Run the baseline workload
- **WHEN** 执行默认 Fleet workload
- **THEN** 测试报告活跃 Session 数、事件数、耗时、订阅通知数和常驻内存

### Requirement: Fleet gates SHALL measure invalid work

门禁 SHALL 统计无变化 Store 通知、无效事件发布、无效唤醒、重复消费和每 Chat 常驻内存，并提供可比较的基线阈值。

#### Scenario: No-op notifications exceed the threshold
- **WHEN** 无变化通知或无效唤醒超过阈值
- **THEN** 门禁返回 FAIL，并列出指标和阈值

#### Scenario: Metrics cannot be collected
- **WHEN** 进程中途退出或关键指标缺失
- **THEN** 门禁返回 INCOMPLETE，不得报告 PASS

### Requirement: Fleet gates SHALL expose machine-readable outcomes

性能门禁 SHALL 使用 `PASS(0)`、`FAIL(1)` 或 `INCOMPLETE(2)` 退出码，并输出结构化结果供 CI 读取。

#### Scenario: All thresholds pass
- **WHEN** workload 完成且所有指标均在阈值内
- **THEN** 门禁返回 PASS(0)

#### Scenario: A hot path changes
- **WHEN** 事件、Inbox、Session 调度或 SSE 热路径发生变更
- **THEN** CI 运行对应 Fleet 门禁

### Requirement: Performance results SHALL not alter production state

Fleet workload SHALL 使用隔离的测试存储和假的 Provider Adapter，不得发送真实外部 Agent 请求或修改用户 Session、凭证和仓库文件。

#### Scenario: Run performance tests locally
- **WHEN** 开发者运行 Fleet 门禁
- **THEN** 测试结束后不会留下生产 Session、外部 delivery 或 Provider 进程
