# Tasks

## 1. Core Adapter 与 Preset 标准

- [x] 1.1 在 Core 增加协议中立的 Adapter、Preset、模型类型、输入输出模态和能力契约，并通过测试验证自定义 Adapter 可以复用已有 Protocol
- [x] 1.2 增加显式 Adapter Registry，验证注册、解析、重复 ID、未知 Adapter 和 Adapter/Protocol 不匹配均返回稳定错误且不回退
- [x] 1.3 为凭证要求、Preset 覆盖和安全元数据增加 Core 测试，验证 Preset 不携带凭证且用户覆盖不修改内置定义

## 2. 模型配置与持久化边界

- [x] 2.1 扩展模型配置、模型定义、快照和摘要以保存 adapterID、presetID、protocol、modelType、模态和能力，并为旧配置提供兼容默认值；通过内存、文件和 SQLite 测试
- [x] 2.2 扩展 Protocol/Server/Client 的模型配置与 Catalog 类型，验证凭证、授权头、Adapter 内部配置和原始上游响应不会进入公共结果

## 3. Integrations Subpath 模块化

- [x] 3.1 将现有 Chat Completions、Messages 和 Provider catalog 实现整理到 `@nexum/integrations/model-adapters/*` subpath，并通过 package exports 和兼容 re-export 测试
- [ ] 3.2 将 Application 的模型运行时改为接收显式 Adapter Registry，验证自定义 Adapter、多个同协议 Adapter 和未知 Adapter 的解析行为

## 4. 官方 Adapter 与内置 Preset

- [ ] 4.1 增加 Responses 协议标准实现，覆盖文本、推理、工具调用、流式事件、用量、取消、回放元数据和错误分类测试
- [ ] 4.2 增加 OpenAI、Anthropic、DeepSeek、Moonshot/Kimi 的 Provider profile 与内置 Preset，验证地址、模型名、鉴权要求、模型类型和能力矩阵
- [ ] 4.3 验证官方 Adapter 通过 `@nexum/integrations/model-adapters` 注册，用户只提供 credentialRef 即可激活，缺少凭证时不发起请求

## 5. Catalog 与 Runtime 集成

- [ ] 5.1 扩展安全 Provider Catalog，返回 adapterID、presetID、模型类型、输入输出模态和能力，并验证内置 Preset 与用户覆盖配置稳定共存
- [ ] 5.2 运行 Application、Server、Protocol、Client、Integration 和持久化全量测试，确认依赖方向、兼容入口和公共错误契约无回归

## Workflow follow-up

- 所有实现任务通过各自的 TDD、代码审查、领域审查和 per-task audit 后，合并回 `develop`。
- 完成整体验证、主规格同步和 OpenSpec verify 后归档 `model-adapter-subpaths`。
