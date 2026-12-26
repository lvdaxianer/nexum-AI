# Proposal

## Why

当前没有配置可解析图片的多模态模型时，图片 Prompt 在部分失败路径会被展示为“`Nexum Service 暂时不可用`”。这会把明确的能力配置问题误导成服务故障，也缺少足够的排障关联信息。

## What Changes

- 为图片输入缺少视觉模型的所有失败路径提供明确、可操作的中文提示。
- 保持 `NEXUM_MULTIMODAL_UNSUPPORTED` 作为稳定错误码，并覆盖同步 admission 与异步 Coding Loop 失败。
- 为异步 Prompt 失败补充带 `traceId`、`requestId`、`sessionID`、`executionID` 和稳定失败分类的结构化 WARN 日志。
- 确保日志不包含图片 Base64、凭据或完整请求体。
- 增加服务端回归测试，验证提示、Session 状态和日志字段。

## Capabilities

### New Capabilities

- `multimodal-error-feedback`: 对不支持图片输入的能力错误提供稳定提示和可关联的诊断日志。

### Modified Capabilities

- `multimodal-prompt`: 图片能力缺失时，服务端必须返回可识别且可行动的能力错误。
- `execution-traceability`: 异步运行失败必须保留安全的失败分类和请求关联摘要。

## Impact

- 影响 `packages/nexum-server` 的 Prompt 错误映射、异步执行观察和服务日志。
- 影响 `packages/nexum-server/test/server.test.ts` 的 Prompt admission 与日志回归覆盖。
- 不新增公共 HTTP 路由，不改变附件格式、模型绑定结构或依赖方向。
