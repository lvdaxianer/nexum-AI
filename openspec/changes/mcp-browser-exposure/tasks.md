# Tasks

## 1. Restore and Reconcile Browser Adapters

- [x] 1.1 从已确认的历史实现恢复 `packages/nexum-integrations/src/browser-use-mcp-browser.ts`、`chrome-devtools-browser.ts`、`browserbase-browser.ts` 及对应测试和导出，并逐个对齐当前 Protocol/Core 类型；验证三个 Adapter 源文件、测试文件和公共导出都存在。
- [x] 1.2 用真实 `McpPort` 连接边界重跑 browser-use MCP 测试，用 Fake CDP/Browserbase Transport 重跑原生 Adapter 测试；验证 `packages/nexum-integrations` focused tests 通过且不创建第二套 MCP Registry。

## 2. Browser Selection and Adapter Contract

- [x] 2.1 在 `packages/nexum-protocol/src/browser-runtime.ts` 增加 `BrowserSelection`、Passthrough/Normalized mode 和稳定选择错误码；先写 `packages/nexum-protocol/test/browser-runtime.test.ts` 的失败测试，再运行 Protocol focused test 观察 RED，最后实现并验证 GREEN。
- [x] 2.2 在 `packages/nexum-core/src/browser-port.ts`、`browser-adapter-registry.ts` 和 `index.ts` 增加 Adapter descriptor、capability 查询、显式选择、重复 ID 拒绝和 close 生命周期；先写 `packages/nexum-core/test/browser-adapter-registry.test.ts`，验证未知 Adapter、重复注册、能力查询和资源关闭。

## 3. Reuse the Existing MCP Tool Catalog

- [x] 3.1 将 `packages/nexum-application/src/local-tools.ts` 的 MCP discovery/binding 逻辑抽取到 `packages/nexum-application/src/mcp-tool-catalog.ts`，保持 `mcp__<server>__<tool>` 命名、Global/Session Scope、Tool Changed refresh 和 `McpPort.callTool` 不变；验证既有 `packages/nexum-application/test/mcp-tools.test.ts` 全部通过。
- [x] 3.2 为 MCP Tool Catalog 增加显式 Server/Scope 过滤和 source metadata，确保 Passthrough 只选择已注册 Server、不生成 `browser_*` 别名、不调用未选中的 Server；先增加 `packages/nexum-application/test/browser-passthrough.test.ts` 失败测试，再验证 Passthrough catalog 和跨 Session 拒绝。

## 4. Compose the Two Browser Modes

- [x] 4.1 修改 `packages/nexum-application/src/browser-runtime.ts` 与 `src/index.ts`，让 Browser 配置支持 `selection`、现有 `McpPort` 和 Adapter Registry；Normalized 通过 Adapter 创建 Backend，Passthrough 复用 MCP Tool Catalog，未配置 Browser 时不创建 Browser 副作用。
- [x] 4.2 在 `packages/nexum-application/src/local-tools.ts`、`session-tool-runtime.ts` 和对应测试中实现 Normalized/Passthrough 工具目录边界：Normalized 只暴露支持的 `browser_*`，Passthrough 保留 `mcp__*`，Builtin/Browser/MCP/local Function 冲突稳定处理；验证 `browser-adapter-selection.test.ts`、`mcp-tools.test.ts` 和 `browser-passthrough.test.ts`。

## 5. Complete the Normalized Browser Runtime

- [x] 5.1 扩展 `packages/nexum-protocol/src/browser-runtime.ts`、`packages/nexum-core/src/browser-port.ts`、`packages/nexum-core/src/browser-controller.ts` 和 `packages/nexum-application/src/browser-tool-runtime.ts`，把 Console、Network、request、login、bounded response 和 credentialRef 纳入统一 Browser Contract；先写 Core/Application failed tests，再实现并验证权限拒绝时 Backend 不收到请求。
- [x] 5.2 验证 Browser Session/Page ownership、stale observation、Profile cleanup、request URL/method/body/timeout/response limits 和敏感字段过滤；运行 `packages/nexum-core` Browser focused tests 与 `packages/nexum-application` Browser focused tests。

## 6. Wire MCP-backed and Native Adapters

- [x] 6.1 让 `browser-use-mcp` Adapter 只依赖现有 `McpPort`、`serverID` 和 `scope`，通过 `listTools`/`callTool` 做显式映射，并验证未知 MCP Tool 不自动转换、上游错误归一化和 credentialRef login；运行 `packages/nexum-integrations/test/browser-use-mcp-browser.test.ts`。
- [x] 6.2 让 Chrome DevTools 和 Browserbase 保持 Native Adapter 边界：Chrome 使用 CDP Transport，Browserbase 使用 `BrowserbaseTransport`，二者不注册为 MCP Server；验证生命周期、close 幂等、无本地 fallback、能力过滤和 secret redaction。
- [ ] 6.3 建立 `packages/nexum-integrations/test/browser-adapter-conformance.test.ts`，让 Playwright MCP、browser-use MCP、Chrome DevTools 和 Browserbase 共享 lifecycle、stale observation、ownership、close 和 no-fallback conformance；验证所有适配器通过同一套契约。

## 7. Security, Lifecycle and Regression Verification

- [ ] 7.1 在 Core/Application 测试中验证 Passthrough 使用 `mcp://<server>/<tool>` 权限资源，Normalized 使用 Browser action/resource 权限，Session A 的 MCP binding 不可被 Session B 调用，且关闭 Browser 不会误删共享 Global MCP。
- [ ] 7.2 验证现有 MCP Registry、OAuth、Credential Store、Session cleanup 和 Tool Changed refresh 没有回归；运行 `bun test` 于 `packages/nexum-core`、`packages/nexum-application`、`packages/nexum-integrations` 和 `packages/nexum-protocol`。

## 8. Documentation and Final Verification

- [ ] 8.1 更新 `docs/capabilities/browser.zh-CN.md`、`docs/capabilities/mcp.zh-CN.md`、`docs/modules/nexum-application.zh-CN.md`、`docs/modules/nexum-core.zh-CN.md` 和 `docs/modules/nexum-integrations.zh-CN.md`，明确一个 MCP Registry、Passthrough 与 Normalized 的差异、配置示例、credentialRef 和 no-fallback；验证 `bun run verify:docs`。
- [ ] 8.2 完成 consistency/security audit，运行四包全量测试、根 `bun run check`、`git diff --check`、凭据扫描和 `openspec validate mcp-browser-exposure --strict`；确认 `browser-use` 集成分支干净后归档 OpenSpec change。

## Workflow follow-up

- 每个任务在独立 `features/✅CHG-003-Tn--中文名称` worktree 中按 RED → GREEN → audit → commit → merge 执行。
- 最终归档目录使用 `openspec/changes/archive/YYYY-MM-DD-mcp-browser-exposure/`，归档前确认所有 tracked tasks 为 `[x]`。
