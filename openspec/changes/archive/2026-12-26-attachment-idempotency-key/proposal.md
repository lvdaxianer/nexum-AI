# Proposal

## Why

当前附件上传会把非 ASCII 文件名编码后直接拼入 `Idempotency-Key`。中文长文件名生成的请求头可能超过 Runtime 的 128 字符校验上限，导致附件在上传前返回“Idempotency-Key 无效”，即使文件大小和格式都符合限制也无法解析。

## What Changes

- 使用确定性的固定长度 ASCII 文件名指纹生成附件上传幂等键。
- 保留同一会话、同一文件元数据重试时的幂等行为，同时保证请求头始终满足 Runtime 的长度和字符约束。
- 增加中文长文件名回归测试，覆盖实际 XLSX 附件上传场景。

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `attachment-resource`: 附件资源上传使用长度受控且可重试的幂等键。

## Impact

- 影响 `packages/nexum-surface-adapter` 的附件资源上传适配器及其测试。
- 不修改 Runtime 的附件 API、服务端校验规则或文件大小限制。
- 不新增运行时依赖；使用浏览器/Bun 提供的 Web Crypto 能力生成固定长度指纹。
