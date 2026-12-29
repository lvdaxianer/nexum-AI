# Tasks

## 1. Browser Protocol Contract

- [x] 1.1 在 `packages/nexum-protocol/src/browser-runtime.ts` 增加 Console、Network、request、login、profile 类型、tool 名、capability 和稳定错误码，并在 Protocol tests 验证敏感输入边界。
- [x] 1.2 运行 `bun test --cwd packages/nexum-protocol`，确认既有 Browser Runtime/Adapter 类型测试和新增测试通过。

## 2. Core Browser Security Ports

- [x] 2.1 扩展 `NexumBrowserBackend`、Controller、Permission 和 ArtifactStore，统一提供 Console/Network/request/login/profile 可选能力和 bounded output。
- [x] 2.2 增加 Core 测试，验证 owner/Workspace、Permission、URL/method/body/timeout、敏感字段脱敏、response limit 和 profile cleanup。
- [x] 2.3 运行 `bun test --cwd packages/nexum-core`、`bun typecheck --cwd packages/nexum-core` 和 `bun run typecheck:tsc --cwd packages/nexum-core`。

## 3. Application Browser Tools

- [x] 3.1 扩展 `packages/nexum-application/src/browser-tool-runtime.ts` 的 capability 过滤和四类新增工具执行映射。
- [x] 3.2 测试 unsupported capability、Normalized/Passthrough namespace、Permission failure、Artifact result 和 Session isolation。
- [x] 3.3 运行 Application Browser/MCP focused tests、`bun typecheck` 和 `bun run typecheck:tsc`。

## 4. Chrome DevTools Adapter

- [x] 4.1 新增 `packages/nexum-integrations/src/chrome-devtools-browser.ts`，用稳定 ID `chrome-devtools` 注册现有 CDP Remote Backend，不添加本地 fallback。
- [x] 4.2 增加 Fake CDP transport 测试，覆盖 session/page/action/diagnostics/close 和 upstream failure。

## 5. browser-use MCP Adapter

- [x] 5.1 新增 `packages/nexum-integrations/src/browser-use-mcp-browser.ts`，使用显式 tools/list mapping，覆盖基础 Browser action、Console/Network、Artifact 和 credentialRef login。
- [x] 5.2 增加 Fake MCP RPC tests，确认未知工具不自动转换、stale observation 和上游错误均返回稳定结果。

## 6. Browserbase Adapter

- [x] 6.1 新增 `BrowserbaseTransport` 和 `packages/nexum-integrations/src/browserbase-browser.ts`，只接受 credentialRef，映射远程 session 生命周期。
- [x] 6.2 增加 Fake Browserbase tests，覆盖 create/close、ownership、timeout、failure、幂等 cleanup 和 secret redaction。

## 7. Cross-provider Conformance

- [x] 7.1 建立统一 Adapter fixture/conformance suite，覆盖 Playwright MCP、Chrome DevTools、browser-use 和 Browserbase。
- [x] 7.2 验证 capability/definitions 一致、stale observation、Session cleanup、Provider close、无隐式 fallback 和未知 MCP Passthrough。

## 8. Application Regression Cleanup

- [ ] 8.1 复现并修复 Web binding Permission/ToolPort timeout，不通过延长 timeout、skip 或全局 mock 绕过。
- [ ] 8.2 复现并确认 `subagent.review.ready` 事件契约，修复重复事件或更新正式事件期望和文档。
- [ ] 8.3 运行 `bun test --cwd packages/nexum-application`，达到 0 failures。

## 9. Documentation and Final Verification

- [ ] 9.1 更新 Browser/MCP/Application/Core/Integration 文档，说明三个 Normalized Adapter、Passthrough、credentialRef、diagnostics、request 限制和无 fallback。
- [ ] 9.2 运行四个受影响包的全量测试、`bun run verify:docs`、根 `bun run check`、`git diff --check` 和凭据扫描。
- [ ] 9.3 运行 OpenSpec strict validation、完成 consistency/security audit、归档 change，并确认 `browser-use` 工作树干净。
