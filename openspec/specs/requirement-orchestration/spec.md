# requirement-orchestration Specification

## Purpose

为需求编排 Plugin 提供按提示词复杂度选择执行路径的能力，使极短且低风险的请求直接交给主 Agent，同时保留复杂需求的结构化编排和风险识别能力。

## Requirements

### Requirement: 短且低风险的提示词跳过编排

需求编排 Plugin SHALL 将去除首尾空白后少于 12 个 Unicode 字符、且不包含复杂度或风险信号的用户提示词直接交给主 Agent，不调用编排模型，也不注入编排运行时消息。

#### Scenario: 能力询问直接放行

- **WHEN** 用户输入“那你能干啥呢”且去除首尾空白后少于 12 个字符
- **THEN** Plugin 不调用编排模型
- **AND** 主 Agent 按原有流程处理该输入

#### Scenario: 短单步请求直接放行

- **WHEN** 用户输入一个少于 12 个字符且不包含复杂度或风险信号的单步请求
- **THEN** Plugin 不返回需求编排运行时消息

### Requirement: 复杂度或风险信号覆盖短路

需求编排 Plugin SHALL 对包含删除、迁移、部署、重构、实现、多模块、并行、权限或数据库等复杂度或风险信号的提示词继续执行编排，无论提示词长度是否少于 12 个 Unicode 字符。

#### Scenario: 短风险请求继续编排

- **WHEN** 用户输入“删除生产数据库”且长度少于 12 个字符
- **THEN** Plugin 仍调用编排模型
- **AND** Plugin 按编排模型结果决定是否注入运行时消息

### Requirement: 非短路请求保持既有编排行为

长度达到 12 个 Unicode 字符的提示词 SHALL 继续经过需求编排模型；其解析、运行时消息格式、失败隔离和主 Agent 执行路径 SHALL 保持不变。

#### Scenario: 达到阈值的需求继续编排

- **WHEN** 用户输入去除首尾空白后长度大于或等于 12 个字符
- **THEN** Plugin 调用编排模型
- **AND** 编排结果为可拆解需求时注入原有格式的运行时上下文

#### Scenario: 编排模型失败仍由宿主隔离

- **WHEN** 一个达到阈值或命中复杂度信号的提示词触发编排模型失败
- **THEN** 宿主继续按既有 Plugin 失败隔离机制处理
- **AND** 主 Agent 不因该 Plugin 失败而改变原有错误处理边界
