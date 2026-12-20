# Spec Delta

## ADDED Requirements

### Requirement: 首增量超时 SHALL 触发一次强制压缩恢复

当模型请求在首个有效增量等待上限内没有收到 reasoning、text 或 tool-call 时，Core SHALL 取消当前请求，强制调用一次 ContextCompactionPort，并在压缩成功后重建当前步骤的模型请求。

#### Scenario: 首增量超时后继续执行
- **WHEN** 当前模型请求在配置的首增量时限内没有产生有效增量且存在可用压缩器
- **THEN** Core SHALL 发布超时和压缩开始事件
- **AND** 压缩成功后 SHALL 只重新发起一次当前模型步骤

#### Scenario: 强制压缩失败
- **WHEN** 首增量超时后的强制压缩失败
- **THEN** Core SHALL 发布 `context.compaction.failed`
- **AND** SHALL 不再发起当前步骤的模型重试
