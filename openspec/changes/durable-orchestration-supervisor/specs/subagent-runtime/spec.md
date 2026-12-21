# Spec Delta

## ADDED Requirements

### Requirement: Child settlement SHALL be bound to the active Dispatch

子代理结算 SHALL 携带并校验 parent Session、child Session、task 或 delegation、dispatch 和 execution epoch。身份不匹配的结算 SHALL 返回可机器判断的拒绝结果，不得静默转换成普通消息。

#### Scenario: Settlement is sent by a stale child execution

- **WHEN** 旧 execution 使用不再活动的 dispatch identity 发送 completed
- **THEN** Runtime SHALL 拒绝该结算并记录 stale 或 rejected 状态
- **AND** 当前活动 child 不得被修改

### Requirement: Child terminal facts SHALL be reconciled independently of worker text

Runtime SHALL 根据 child Session 终态、执行记录和安全结果快照重建结算事实；缺少自然语言 `summary` 不得使真实终态永久卡住，也不得将没有终态事实的文本声明标记为成功。

#### Scenario: Child is terminal without a summary

- **WHEN** child Session 已进入 completed 但结果摘要为空
- **THEN** Runtime SHALL 进入 verifying 或 recovery 分支
- **AND** SHALL 不把空摘要直接当作 accepted completion

### Requirement: Parent continuation SHALL survive process restart

父 continuation 已经开始但尚未完成时，Runtime 重启 SHALL 将其恢复为 pending 或 retryable，并 SHALL 继续使用原 parent Session 和 Run identity，不得创建重复父运行或重复用户提示。

#### Scenario: Runtime restarts after wake event creation

- **WHEN** parent resume event 已持久化但父进程在投递前退出
- **THEN** 启动恢复 SHALL 重新投递该 event
- **AND** 同一个 event 不得启动两个并发 parent execution

