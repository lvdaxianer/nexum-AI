# default-runtime-routing Specification

## Purpose
为默认 Workbench 规定直接、可预测的 Prompt 路由，避免普通问题被隐式分类并额外等待一次模型调用，同时不限制调用方显式启用高级编排能力。

## Requirements

### Requirement: Default runtime SHALL skip implicit intent analysis

默认 Workbench 在没有显式编排配置或持久化 Goal 的情况下 SHALL 将用户 Prompt 直接交给主 Agent，不得在主模型前自动调用独立的意图分析模型，也不得注入自动需求编排消息。

#### Scenario: Plain question uses the main model directly

- **WHEN** 用户在默认 Workbench 中提交普通信息问题且未显式启用编排
- **THEN** Runtime 直接进入主 Agent 流程
- **AND** 不产生独立的意图分析模型调用
- **AND** 不产生需求编排运行时消息

#### Scenario: Plain action request does not enter Goal automatically

- **WHEN** 用户提交需要回答或执行建议的普通请求且未启用持久化 Goal
- **THEN** Runtime 不因隐式意图判断创建 GoalRun
- **AND** 主 Agent 按原有普通 Prompt 生命周期完成或等待必要交互

#### Scenario: Explicit orchestration remains available

- **WHEN** 调用方显式配置需求编排插件
- **THEN** Runtime 允许该插件按其自身契约执行
- **AND** 默认 Workbench 的直接路由约束不限制显式配置
