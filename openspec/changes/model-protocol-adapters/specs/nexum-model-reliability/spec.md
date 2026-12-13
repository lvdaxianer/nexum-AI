# Spec Delta

## MODIFIED Requirements

### Requirement: Model failures SHALL expose stable retry classification

模型适配器 SHALL 将不同协议和 Provider 的失败转换为稳定的类别，并提供安全的上游状态信息；调用方 SHALL 能区分网络、超时、限流、上游服务、认证、无效请求、上下文超限和无效响应。

#### Scenario: Retryable upstream failure

- **WHEN** 模型请求因网络中断、请求超时、限流或上游服务暂时不可用而失败
- **THEN** 运行时 SHALL 将失败标记为可重试，并保留安全的重试等待信息

#### Scenario: Permanent request failure

- **WHEN** 模型请求因认证失败、无效请求、无效响应或未配置而失败
- **THEN** 运行时 SHALL 将失败标记为不可重试，并不得自动再次发送相同请求

#### Scenario: Context overflow

- **WHEN** 模型服务明确拒绝当前上下文大小
- **THEN** 运行时 SHALL 将失败标记为上下文超限，并交给上下文恢复流程处理
