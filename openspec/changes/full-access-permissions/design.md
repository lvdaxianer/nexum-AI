# Design

## Context

当前权限 UI 通过全局 `action = "*"`、`resource = "*"`、`effect = "allow"` 表示完全访问；Core 的 `evaluateNexumPermissionPolicy` 会先处理 deny，再对危险请求要求精确资源规则，因此该通配规则在外部目录和危险命令上被降级为 `ask`。

## Goals / Non-Goals

**Goals:**

- 让 UI 已定义的完全访问策略在 Permission Broker 中真正表示“无需询问”。
- 保留明确 deny 的优先级，避免完全访问意外变成无条件执行。
- 让普通模式的宽泛 action 规则继续受到危险资源精确匹配保护。
- 用真实策略判定测试锁定工作区外路径、危险命令和重复确认场景。

**Non-Goals:**

- 不删除操作系统权限、Sandbox policy 或 Host 执行边界。
- 不改变 Goal mode 的已有自动放行语义。
- 不修改策略存储结构、HTTP API 或权限 UI 文案。

## Decisions

1. **使用现有全局通配规则作为完全访问标记。** UI 已经把“完全访问”持久化为 `* / * / allow`，无需增加模式字段或迁移。普通 `shell * / allow`、`write * / allow` 等 action-specific 规则仍走现有危险资源精确匹配逻辑。
2. **在危险操作过滤前识别完全访问标记。** 评估顺序保持为：收集匹配规则、先处理 deny、再识别全局通配 allow、最后执行普通危险操作精确匹配。这样明确 deny 仍然优先，而完全访问不会被错误降级为 ask。
3. **只改变 Permission Broker 的审批层。** 运行时 Host/Sandbox 仍可以在执行边界拒绝请求；本修复只保证“完全访问”不再产生用户权限询问，不承诺绕过操作系统或注入的执行安全边界。

## Risks / Trade-offs

- [Risk] 任意调用方通过权限策略 API 写入全局 `* / * / allow` 也会获得完全访问语义 → 该规则本身就是当前 UI 的完全访问持久化表示，且策略 API 已受宿主权限控制；保留 deny 优先级和执行边界作为最终约束。
- [Risk] 现有测试会把通配 allow 的危险请求视为 ask → 更新测试名称和断言，新增 action-specific 宽规则仍 ask 的覆盖，避免安全保护被整体放宽。

## Migration Plan

无需数据迁移。已有全局 `* / * / allow` 规则升级后立即按完全访问处理；切回智能或每次询问模式时，现有 UI 会删除全局规则并重新写入对应策略。
