# Spec Delta

## ADDED Requirements

### Requirement: 首增量超时恢复 SHALL 有界且可取消

当模型请求在首增量时限内没有产生有效增量时，Runtime SHALL 在没有可见输出的前提下最多执行一次“强制压缩并重试”；第二次首增量超时 SHALL 返回稳定错误并结束当前模型步骤。

#### Scenario: 压缩恢复后成功
- **WHEN** 首次模型请求首增量超时，强制压缩成功，且第二次请求产生有效增量
- **THEN** Runtime SHALL 完成当前模型步骤
- **AND** SHALL 不得重复提交用户 Prompt 或重复执行已经完成的工具调用

#### Scenario: 重试预算耗尽
- **WHEN** 强制压缩后的第二次模型请求仍然首增量超时
- **THEN** Runtime SHALL 停止自动恢复
- **AND** SHALL 返回稳定的模型首增量超时错误

#### Scenario: 用户在恢复期间取消
- **WHEN** 用户在压缩或首增量恢复请求期间取消 Session
- **THEN** Runtime SHALL 取消压缩后的模型请求和后续重试
- **AND** SHALL 将运行结算为 cancelled
