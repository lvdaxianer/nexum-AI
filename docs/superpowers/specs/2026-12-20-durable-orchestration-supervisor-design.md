# 持久化编排监督器设计

## 目标

让多子任务目标的完成事实由 Runtime 持久化屏障决定，而不是由模型当前回合、自然语言回执或内存 Promise 决定。父 Session 可以结束一个回合，但只要仍有 required Task、活动 Dispatch 或可恢复事件，就必须保持可恢复并继续推进。

## 核心模型

```text
Run
 ├─ Task（计划中的真实交付物）
 │   └─ Dispatch（一次执行尝试，带 attempt/epoch/lease）
 ├─ Evidence（验收事实引用）
 └─ Outbox（父 Session 唤醒事件）
```

Run、Task、Dispatch、Outbox 分开持久化，避免把重试、旧回调和父唤醒混成一个 delegation 快照。状态更新采用版本或 epoch 条件保护，重复事件幂等，旧尝试只能记录 stale，不能覆盖新尝试。

## 状态与终态

父 Coding Loop 的 `completed` 只代表当前回合完成。Run 只有满足以下条件才能 `completed`：所有 required Task 成功、没有活动 Dispatch、验收证据通过、最终验证通过。丢失回执进入 `recovering`，子任务未结束进入 `waiting_children`，取消未收敛进入 `cancelling`。

子任务结算先写入 Run/Task/Dispatch 事实，再写入 `parent.resume_required` Outbox，最后才尝试唤醒父 Session。父恢复时重新读取 Run，而不是相信旧通知中的摘要。

## 恢复与取消

每个 Dispatch 使用租约和最近活动时间。Watchdog 处理过期执行：复用可继续的 child、创建新的 attempt，或记录不可恢复失败。取消先进入 `cancelling`，传播到全部活动 child，等所有 Dispatch 收敛后才进入 `cancelled`。

## 验证

自动化测试覆盖 barrier、旧 epoch、重复结算、Outbox 重启、租约恢复和取消；浏览器测试使用 30 个跨后端、worker、前端、协议、测试和文档的真实复杂任务，最多 8 个并发，连续执行 10 轮并验证父状态不会提前完成。

