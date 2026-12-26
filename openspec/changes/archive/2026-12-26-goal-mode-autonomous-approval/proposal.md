# Proposal

## Why

当前 Goal 模式只自动通过未命中策略的 `ask` 权限，显式 `deny`、工作空间外资源确认和 Question 仍会阻塞 Session；模型也可能在业务目标尚未完成时声明结束。Goal 模式需要成为真正的自主执行模式：自动处理交互，并在可验证的目标结果达成前持续推进。

## What Changes

- 修改 Goal 模式的权限优先级：启用时所有 Permission 请求默认 `allow`，包括显式 `deny` 和 `requiresExplicitConsent` 请求。
- Goal 模式不创建新的 pending Permission，并在模式启用时自动结算已有 pending Permission。
- Goal 模式自动回答结构化 Question：优先选择标记为“推荐”的选项，没有推荐项时选择第一个选项；已有 pending Question 也自动结算。
- 引入 Goal 执行完成门禁：模型声明完成后，Runtime 必须基于冻结的完成条件和验证结果决定是否结束；未完成时继续执行并反馈未满足条件。
- 保留普通模式、用户取消、不可恢复失败、操作系统和沙箱硬边界的既有语义。
- 更新 Goal 模式 API 文档、Core/Application 测试和验收说明；不改变 HTTP 路由形状，不手工修改生成 Client。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `goal-mode`: 修改 Goal 模式对 Permission、Question 和完成判定的运行时要求。

## Impact

- 影响 `packages/nexum-core` 的 Permission Broker、Question 处理和 Coding Loop 完成门禁。
- 影响 `packages/nexum-application` 的 Broker 组合与 Goal 模式切换联动。
- 影响 `packages/nexum-server` 的 Goal 模式行为文档和集成测试，但不改变公共 HTTP 形状。
- 影响 `apis/nexum.md` 及对应多语言 API 文档中的 Goal 模式语义。
- 不新增运行时依赖，不写入永久全局权限策略。
