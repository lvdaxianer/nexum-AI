# model-capacity-contract Specification

## Purpose
为所有模型适配器提供统一、协议中立且不依赖远程计数接口的上下文容量和输出预算契约，让压缩与请求预算使用同一份可验证模型元数据。

## Requirements

### Requirement: Custom models SHALL require complete capacity metadata

新的自定义模型配置和更新 SHALL 同时提供 `contextWindow` 与 `maxOutputTokens`。两个字段 SHALL 是正整数，且 `maxOutputTokens` SHALL 不大于 `contextWindow`；缺失、零、负数、非整数、非有限数和超界值 SHALL 被拒绝，并返回指向容量字段的稳定校验错误。

#### Scenario: Reject a custom model without capacity

- **WHEN** 用户创建或更新自定义模型但缺少 `contextWindow` 或 `maxOutputTokens`
- **THEN** Server 和持久化边界拒绝请求
- **AND** UI 显示对应字段的必填错误
- **AND** 不覆盖此前有效模型配置

#### Scenario: Reject an invalid capacity relation

- **WHEN** 自定义模型的最大输出不是正整数或大于总上下文长度
- **THEN** 请求以稳定的模型配置校验错误结束
- **AND** 不发起上游模型请求

### Requirement: Official presets SHALL preserve verified capacity metadata

官方 preset SHALL 在本地携带已从官方文档核实的 `contextWindow`；只有官方明确公开的最大输出才填写 `maxOutputTokens`。未核实的字段 SHALL 保持缺失，不得通过远程计数接口或猜测补齐。

#### Scenario: Use verified official limits

- **WHEN** Runtime 注册官方适配器
- **THEN** preset 和 provider catalog 返回已核实的上下文窗口及可用最大输出
- **AND** 目录不包含凭据、授权头或远程计数响应原文

### Requirement: Runtime SHALL calculate a bounded output budget locally

当模型只有 `contextWindow` 时，Runtime SHALL 根据当前输入 token 数和安全预留计算剩余上下文；当 Provider 提供 `maxOutputTokens` 时，Runtime SHALL 取 Provider 上限、剩余上下文和 Nexum 全局安全上限的最小值。该计算 SHALL 同步、本地完成，不得调用 Provider token 计数 HTTP 接口。

#### Scenario: Bound output when provider output is unknown

- **WHEN** 模型提供总上下文但没有最大输出
- **THEN** 请求输出预算不超过当前剩余上下文
- **AND** 请求输出预算不超过 Nexum 全局安全上限

### Requirement: Capacity metadata SHALL flow through public model contracts

模型配置、模型定义、模型快照、Provider catalog 和 ModelPort SHALL 能够携带容量元数据；公共 HTTP API 增加字段后 SHALL 重新生成 Client，不得手改生成文件。

#### Scenario: Preserve capacity through configuration

- **WHEN** 用户保存一个包含容量元数据的自定义模型
- **THEN** list/get/catalog/runtime snapshot 返回相同的容量数值
- **AND** 凭据值仍不会出现在任何公共响应中
