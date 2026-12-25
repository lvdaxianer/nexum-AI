# Spec Delta

## ADDED Requirements

### Requirement: Attachment upload idempotency keys SHALL be bounded and ASCII-safe

附件资源上传 MUST 为每个文件生成确定性的 ASCII 幂等键，且键值长度 MUST 不超过 Runtime 接受的请求头上限；文件名包含中文或其他非 ASCII 字符时也不得导致上传在资源创建前失败。

#### Scenario: Upload an attachment with a long Chinese filename

- **WHEN** 用户上传文件名为 `西南油气孪生工具平台验证测试问题同步.xlsx` 的附件
- **THEN** 客户端发送的 `Idempotency-Key` 只包含 ASCII 字符、长度不超过 128 个字符，并且 Runtime 接受资源创建请求

#### Scenario: Retry the same attachment creation

- **WHEN** 同一会话使用相同文件名、大小和修改时间再次创建同一附件
- **THEN** 客户端生成相同的幂等键，使 Runtime 能够复用既有创建结果而不产生重复资源
