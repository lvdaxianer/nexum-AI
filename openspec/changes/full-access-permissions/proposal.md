# Proposal

## Why

当前“完全访问”模式通过全局 `* / * / allow` 表示，但 Core 对危险命令和工作区外路径仍强制要求资源精确匹配，导致用户选择完全访问后仍收到 `external_directory` 权限询问。该行为与模式名称和用户预期不一致，也阻断了长任务自动执行。

## What Changes

- 将全局 `* / * / allow` 解释为完全访问模式：除明确 `deny` 外，所有工具请求直接允许。
- 完全访问模式覆盖工作区外路径、危险 Shell 命令和其他 `requiresExplicitConsent` 请求。
- 保留普通模式的危险操作与工作区外资源的精确授权规则，不扩大普通 `shell * / allow` 或 `write * / allow` 的权限。
- 保留 deny 优先级：匹配到明确拒绝规则时仍拒绝，不转换为询问。
- 添加 Core 权限策略回归测试，覆盖完全访问、外部路径、危险命令和 deny 优先级。

## Capabilities

### New Capabilities

- `full-access-permission-mode`: 定义完全访问模式对所有工具请求的放行语义。

### Modified Capabilities

- `host-security-boundary`: 完全访问模式可以绕过 Permission Broker 的显式同意，但仍受操作系统和 Host/Sandbox 边界约束。
- `resource-space-access`: 外部资源仍在普通模式下要求显式同意，完全访问模式作为明确的用户策略例外直接放行。

## Impact

- 影响 `packages/nexum-core/src/permission-policy.ts` 的策略判定和 `packages/nexum-core/test/permission-policy.test.ts`、`permission.test.ts` 的回归测试。
- 不新增公共 HTTP 路由，不修改权限策略存储格式，不改变 UI 的模式切换协议。
- 运行时仍保留显式 deny、操作系统权限、Host/Sandbox 注入策略以及执行边界检查。
