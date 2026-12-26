# Proposal

## Why

当前普通文件工具虽然校验了工作空间路径，但 Shell 仍可能通过绝对路径、重定向或扫描命令访问工作空间外的宿主机目录。附件上传后也必须始终留在会话绑定的文件存储空间中，不能因为模型看到文件名就回退到宿主机路径。现在需要把这两个受控空间和外部访问申请统一成 Core 可复用的门禁，避免工具实现各自放行。

## What Changes

- 在 Core 中定义统一的资源空间语义：`workspace`、`file-space`、`external`。
- 为工具请求增加空间分类和显式同意标记，外部空间访问必须进入权限交互，Goal mode 不能绕过该门禁。
- 让 Host、文件工具、Shell 工具和附件资源统一经过空间门禁；附件只接受会话绑定的 `attachmentID`，不接受宿主机绝对路径作为替代入口。
- 将工作空间路径和文件存储空间路径的解析、会话绑定、越权拒绝和稳定错误固化为测试。
- 扩展权限请求快照与服务端策略动作，使前端能够显示“访问工作空间外资源”的申请并作出允许一次、始终允许或拒绝决定。

## Capabilities

### New Capabilities

- `resource-space-access`: 定义工作空间、会话文件存储空间和外部空间的分类、隔离及权限门禁。

### Modified Capabilities

- `host-security-boundary`: Host 请求在执行前必须经过统一空间分类；外部 Shell/文件访问不得被宽泛规则或 Goal mode 静默放行。
- `attachment-resource`: 附件资源只能通过会话绑定的文件存储空间读取，并禁止借助宿主机路径绕过资源生命周期。

## Impact

- 影响 `packages/nexum-core` 的工具请求、权限 Broker 和 Coding Loop。
- 影响 `packages/nexum-integrations` 的本地 Host 路径及 Shell 执行适配器。
- 影响 `packages/nexum-function-calling` 的 filesystem、shell、attachment 工具端口契约。
- 影响 `packages/nexum-server` 的权限请求快照和权限策略动作；现有工作空间内调用保持兼容。
- 新增 Core、Host、附件和 Server 回归测试；不改变附件上传上限或现有 subpath 导出。
