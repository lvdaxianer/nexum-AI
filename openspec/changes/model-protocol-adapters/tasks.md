# Tasks

## 1. Core 协议抽象

- [x] 1.1 定义协议中立的模型协议标识、请求/回放语义和协议注册表端口，并验证未知协议不会静默回退
- [x] 1.2 为模型配置、模型定义、快照和安全 Catalog 增加显式协议字段及确定性摘要，验证旧配置使用兼容默认协议且凭证不进入公开结果
- [x] 1.3 为 Core 协议注册、协议解析、快照匹配和安全元数据编写测试，并通过 `packages/nexum-core` 的测试与类型检查（300 tests pass）

## 2. Chat Completions 协议

- [x] 2.1 将现有 OpenAI-compatible 请求体、SSE/JSON 流解析、工具调用和错误映射收敛为通用 Chat Completions 协议实现，验证现有 `ModelPort` 注入入口继续可用
- [x] 2.2 覆盖 Chat Completions 的多消息转换、工具参数原始 JSON、reasoning、用量、完成顺序、取消、错误脱敏和快照不匹配场景，并通过 Integration 测试与类型检查

## 3. Messages 协议与 DeepSeek 配置剖面

- [x] 3.1 实现协议中立的 Messages 内容块转换、thinking、tool_use/tool_result、签名回放和流式解析，不在 Core 引入 DeepSeek 专属类型
- [x] 3.2 增加 DeepSeek Messages 的 endpoint、鉴权、reasoning effort、动态模型目录配置剖面，并验证协议实现可被多个 Provider 配置复用
- [x] 3.3 覆盖 Messages 的文本/推理/工具/用量/完成、原始参数、回放元数据、取消、unsupported option 和错误分类场景，并通过 Integration 测试与类型检查

## 4. 应用、服务和公共 API 接入

- [x] 4.1 让 Application 的模型解析、探针和 Coding Loop 使用协议运行时，同时保留显式注入的 `ModelPort` 优先级，并验证多协议模型可以并列解析
- [x] 4.2 更新 Protocol/Server 的配置、快照和 Catalog 边界，验证凭证、授权头和原始上游错误不会出现在响应中
- [x] 4.3 若公共 `HttpApi` 发生变化，从 `packages/client` 运行 `bun run generate`，并通过相关 Protocol、Server、Client 测试和类型检查（本仓库不存在 `packages/client` 或 `generate` 脚本；直接源码客户端位于 `packages/nexum-client`，已同步类型、请求方法和测试，并记录生成命令不适用）

## 5. 集成验证

- [x] 5.1 运行受影响包的测试、类型检查和 `bun run check`，验证无新增依赖方向违规（受影响包全量测试通过，`bun run check` 16/16 packages pass）
- [x] 5.2 运行 OpenSpec 严格校验、代码审查和任务级审计，确认所有规格场景均有实现或测试证据（`git diff --check`、Oxlint、OpenSpec strict 和任务审计通过）

## Workflow follow-up

- 完成每个任务的 TDD、验证、审查和提交后，将任务分支合并回 `develop`，再关闭对应 worktree。
- 所有实现任务完成并通过整体验证后归档 OpenSpec change，并复核归档后的主规格。
