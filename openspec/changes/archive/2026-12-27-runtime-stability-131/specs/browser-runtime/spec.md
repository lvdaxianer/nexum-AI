# Spec Delta

## ADDED Requirements

### Requirement: Browser waits SHALL never schedule a negative timeout

浏览器等待实现 MUST 在计算 deadline 剩余时间后先判断是否已到期；已到期时 MUST 直接返回 timeout 结果，不得向 `setTimeout` 传入负数。

#### Scenario: Wait deadline is already expired
- **WHEN** 等待检查发现 `deadline - monotonicTime()` 小于或等于零
- **THEN** 等待立即返回 `timedOut=true`
- **AND** 不调用带负数 delay 的 `setTimeout`

#### Scenario: Wait remains within its deadline
- **WHEN** deadline 剩余时间为正数
- **THEN** 等待只使用该正数安排超时计时器
- **AND** 在超时后释放等待操作
