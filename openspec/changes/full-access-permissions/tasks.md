# Tasks

## 1. 完全访问权限判定

- [x] 1.1 在 `packages/nexum-core/test/permission-policy.test.ts` 增加 RED 回归测试：全局 `* / * / allow` 对危险 Shell 命令和工作区外路径返回 `allow`，并验证匹配的 deny 仍返回 `deny`；已观察到当前精确匹配保护导致测试失败
- [x] 1.2 在 `packages/nexum-core/src/permission-policy.ts` 识别全局 `* / * / allow` 完全访问标记，并在 deny 判定之后直接返回 allow；保持 action-specific 宽规则的危险资源精确匹配行为；focused policy test 已通过
- [x] 1.3 在 `packages/nexum-core/test/permission.test.ts` 增加 Permission Broker 级别的外部目录回归测试，验证完全访问不会创建 pending permission；focused Permission Broker test 已通过

## 2. 变更审计与验证

- [x] 2.1 运行 `openspec validate full-access-permissions --strict`、`bun test packages/nexum-core/test/permission-policy.test.ts packages/nexum-core/test/permission.test.ts` 和 `bun run check`；OpenSpec、42 个 focused tests 与 lint 已通过；全仓检查被既有 `@nexum/core` → `@nexum/application` 缺失 `@nexum/function-calling` 类型依赖阻断，错误不在本次 diff
- [x] 2.2 对完整 diff 执行实现计划一致性审计和权限边界审计，确认没有修改 API、存储格式或操作系统/Host/Sandbox 边界；审计通过，变更仅涉及 Core 策略判定与回归测试

## Workflow follow-up

- 完成验证后归档 `full-access-permissions` OpenSpec change，并将任务分支合并回 `develop`。
