# Tasks

## 1. Browser Adapter Contract

- [x] 1.1 在 `packages/nexum-protocol/src/browser-runtime.ts` 增加 Adapter ID、Normalized/Passthrough 模式、Adapter capability、选择配置和安全状态类型，并通过 Protocol 类型测试验证配置边界和稳定错误码。
- [x] 1.2 在 `packages/nexum-core/src` 增加 Provider-neutral Browser Adapter Port/Descriptor/Registry 契约，复用现有 `NexumBrowserBackend`，并通过 Core 单元测试验证重复 ID、未注册 Adapter、能力查询和资源关闭行为。

## 2. User-controlled Adapter Selection

- [x] 2.1 在 Application 中增加可选 Browser Adapter 配置解析和选择逻辑，确保未启用 Browser 时不创建 Adapter、MCP 连接或 Browser Tool，并通过 composition tests 验证现有无 Browser Runtime 行为不变。
- [x] 2.2 将选中 Adapter 的 capabilities 投影到 Session Browser Tool Catalog，禁止未选中 Adapter 接收动作，并通过 Session Tool Runtime tests 验证 Normalized Mode、unsupported capability 和默认关闭 fallback。

## 3. MCP Passthrough Mode

- [x] 3.1 复用现有 MCP Registry 和 Tool Runtime，实现用户显式启用的 MCP Server 原始 Tool 注册与 Session scope 过滤，并通过 MCP fixture tests 验证 `tools/list`、`tools/call`、断开连接和跨 Session 拒绝。
- [x] 3.2 增加 Normalized/Passthrough Tool Catalog 冲突、权限、凭据脱敏和生命周期测试，验证原始 MCP Tool 不会改变 Browser Contract，也不会在 Browser 未配置时注入模型目录。

## 4. Playwright MCP Adapter

- [x] 4.1 在 `packages/nexum-integrations` 实现 Playwright MCP 到 `NexumBrowserBackend` 的语义映射，覆盖 session/page、snapshot、navigate、click、fill、press、scroll、wait 和 screenshot，并在 adapter 失败时返回统一 Browser error。
- [x] 4.2 使用 Fake MCP RPC transport 编写 Integration tests，覆盖 `tools/list` 能力发现、`tools/call` 参数映射、Observation/ActionResult 转换、stale reference 和 close 清理；验证 Core 不引入 Playwright/MCP 具体依赖。

## 5. Runtime Integration and Documentation

- [ ] 5.1 将 Adapter Registry 接入 Application Runtime close、Session cleanup、EventSink 和 ArtifactStore，验证 Browser Session ownership、事件顺序和资源释放不回归。
- [ ] 5.2 更新 Browser/MCP 使用文档和配置示例，说明 Browser opt-in、Adapter 选择、Normalized/Passthrough 模式和 unsupported capability 行为，并运行文档验证脚本。

## 6. Broader Verification

- [ ] 6.1 在受影响包目录运行 focused tests、`bun typecheck` 和必要的 `bun run typecheck:tsc`，确认所有任务的测试、类型和契约验证通过。
- [ ] 6.2 在仓库根目录运行 `bun run check`，执行 OpenSpec validation、plan-implementation consistency audit 和最终安全/凭据泄漏检查，确认 Browser 未配置时现有 Agent 行为保持不变。

## Workflow follow-up

- 在所有任务通过 review、per-task audit 和 commit gate 后，将完成的 task branches 按 `SOURCE_BRANCH=browser-use` 逐一合并。
- 完成最终 audit 后归档 `browser-adapter-providers` OpenSpec change，并验证 `browser-use` 集成分支包含全部变更。
