# Spec Delta

## MODIFIED Requirements

### Requirement: Streaming protocol output SHALL have stable ordering and termination

协议实现 SHALL 将上游流转换为稳定的文本、推理、工具调用、用量和完成事件；工具参数增量 SHALL 保持原始 JSON 字符串，完成事件后不得产生新的事件。协议实现 SHALL 同时识别协议终止事件和干净 EOF，并在任一正常终止路径只产生一个完成事件。

#### Scenario: Stream text and a tool call

- **WHEN** 上游交错返回文本增量、工具参数增量和用量
- **THEN** 调用方观察到保持上游顺序的语义事件
- **AND** 工具参数可被重新拼接为原始 JSON

#### Scenario: Complete a stream

- **WHEN** 上游返回终止原因、协议终止事件或干净 EOF
- **THEN** 运行时先发布完整的安全用量（若有）再发布唯一完成事件
- **AND** 完成事件之后的上游数据被忽略或视为无效响应

### Requirement: Protocol execution SHALL preserve cancellation and replay state

协议实现 SHALL 尊重 AbortSignal，并保留恢复下一次请求所需的安全消息标识、签名和供应商元数据；取消或失败不得伪装成成功完成。取消或超时时 SHALL 释放响应 reader 和上游请求资源。

#### Scenario: Cancel an active request

- **WHEN** 调用方在流式请求期间触发 AbortSignal
- **THEN** 上游请求和流读取被中止
- **AND** 调用方得到可区分的取消结果
- **AND** 底层 reader 在有限时间内被关闭

#### Scenario: Resume with protocol metadata

- **WHEN** 下一次请求包含上一轮产生的协议回放元数据
- **THEN** 协议实现将其放回对应的消息或内容块
- **AND** 不会生成新的伪造标识或丢弃必要签名
