# model-stream-termination Specification

## Purpose

为模型协议流定义可观察且有界的增量输出和终止语义，使上游流格式不完整、连接空闲、用户取消或请求超时时，调用方仍能得到唯一、可恢复的运行结果。

## Requirements

### Requirement: Model streams SHALL emit ordered incremental output

模型协议流 SHALL 按上游顺序产出文本、推理、工具调用和用量事件；收到首个可见增量后，调用方 SHALL 能在完整响应结束前观察到该增量。

#### Scenario: Receive streamed text

- **WHEN** 上游发送多个合法的文本增量
- **THEN** 协议调用方 SHALL 按原始顺序收到多个文本事件，不得等待完整响应后才合并为一个事件

### Requirement: Model streams SHALL settle on explicit termination or clean EOF

模型协议流 SHALL 在收到协议终止事件、`[DONE]` 或干净 EOF 后只产生一个完成事件；完成事件之后的上游数据 SHALL 被忽略或视为无效响应。

#### Scenario: Provider closes after final delta

- **WHEN** 上游已经发送至少一个合法增量并在未发送 `[DONE]` 的情况下正常关闭连接
- **THEN** 协议 SHALL 将该流视为正常结束并产生唯一完成事件

#### Scenario: Provider sends an explicit terminator

- **WHEN** 上游发送 `[DONE]` 或协议定义的终止事件
- **THEN** 协议 SHALL 立即产生唯一完成事件并停止继续读取

### Requirement: Model stream cancellation SHALL close upstream resources

模型协议流 SHALL 尊重 AbortSignal；调用方取消或超时时，协议 SHALL 停止等待流、关闭上游响应资源并返回可区分的取消或超时错误，不得把取消伪装成成功完成。

#### Scenario: Cancel an idle stream

- **WHEN** 调用方在上游流没有新数据时触发 AbortSignal
- **THEN** 协议 SHALL 在有限时间内结束 reader 和请求，并返回取消或超时错误

### Requirement: Model stream inactivity SHALL be bounded

模型协议流 SHALL 支持配置的空闲等待上限；超过上限仍未收到新的有效数据时，协议 SHALL 取消流并返回稳定的 timeout 错误。

#### Scenario: Stream stays open without data

- **WHEN** 上游响应保持连接打开但超过空闲时限没有新数据
- **THEN** 运行时 SHALL 结束该模型步骤并发布可观察的超时终态，不得继续显示无限运行

### Requirement: 首个有效模型增量 SHALL 有独立等待上限

模型流 SHALL 支持独立的首增量等待时限；`assistant.reasoning`、`assistant.text` 和 tool-call 属于有效增量，服务端 thinking heartbeat 不属于有效增量。

#### Scenario: 首个 reasoning 增量及时到达
- **WHEN** 模型在首增量时限内发送 reasoning、text 或 tool-call
- **THEN** Runtime SHALL 取消首增量 watchdog
- **AND** SHALL 继续使用现有流空闲超时和正常终止语义

#### Scenario: 首个有效增量超时
- **WHEN** 模型在首增量时限内没有发送任何有效增量
- **THEN** Runtime SHALL 通过 AbortSignal 取消上游流
- **AND** SHALL 返回可区分的首增量超时错误
