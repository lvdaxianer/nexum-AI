# Browser Provider Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成统一 Browser 诊断、请求、登录态和 Profile 边界，并补齐 Chrome DevTools、browser-use、Browserbase 三类标准化 Adapter，同时保留任意 MCP 的显式 Passthrough。

**Architecture:** Protocol 定义厂商无关的 capability、tool 和安全错误；Core 通过 Browser Port/Controller 执行 ownership、Permission、timeout 和 Artifact 约束；Integration 为每个 Provider 独立实现 Adapter。未知 MCP 不自动语义推断，没有明确 mapping 和契约测试的 MCP 只能使用 Passthrough。凭据通过 `credentialRef` 在 Integration 边界注入，模型不接收密码、Cookie、Authorization header 或完整响应体。

**Tech Stack:** Bun、TypeScript、`@nexum/protocol`、`@nexum/core`、`@nexum/application`、`@nexum/integrations`、McpPort、Playwright/CDP、Browserbase Transport、Fake MCP RPC、OpenSpec。

---

## 执行拆分

所有 task 从 `browser-use` 创建独立 worktree，按 task 完成后合并回 `browser-use`。Task 4、5、6 可以并行；其余任务按顺序执行。

## Task 1: 扩展 Browser Protocol Contract

**Files:** `packages/nexum-protocol/src/browser-runtime.ts`、`packages/nexum-protocol/src/index.ts`、`packages/nexum-protocol/test/browser-runtime.test.ts`、`packages/nexum-protocol/test/browser-adapter.test.ts`

- [ ] 增加 `BrowserConsoleMessage`、`BrowserNetworkRequest`、`BrowserRequestInput`、`BrowserRequestResult`、`BrowserLoginInput` 和 `BrowserLoginStatus`。Response body 只能使用 Artifact 引用；login input 只允许 `credentialRef`，禁止 password/token/cookie 字段。
- [ ] 增加 capability：`browser.console.read`、`browser.network.read`、`browser.request`、`browser.auth.login`、`browser.profile.status`、`browser.profile.clear`。
- [ ] 增加错误码：`browser_request_denied`、`browser_sensitive_data_denied`、`browser_credential_not_configured`、`browser_auth_required`、`browser_profile_scope_denied`、`browser_response_limit_exceeded`。
- [ ] 测试 method 白名单、secret 字段拒绝、工具名/capability 名稳定和既有 Browser Action 不回归。
- [ ] 运行 `bun test --cwd packages/nexum-protocol test/browser-runtime.test.ts test/browser-adapter.test.ts`，全部通过后提交：

```bash
git commit -m "feat(protocol): 扩展 Browser 诊断请求和登录态契约"
```

## Task 2: 扩展 Core Browser Port 与安全边界

**Files:** `packages/nexum-core/src/browser-port.ts`、`packages/nexum-core/src/browser-controller.ts`、`packages/nexum-core/src/browser-permission.ts`、`packages/nexum-core/src/browser-artifact.ts`、`packages/nexum-core/src/index.ts`；测试放在对应 `packages/nexum-core/test/browser-*.test.ts`。

- [ ] 为 `NexumBrowserBackend` 增加可选 `consoleMessages`、`networkRequests`、`request`、`login`、`profileStatus`、`clearProfile` 方法，所有方法接收当前 Session/Page 上下文。
- [ ] Controller 统一执行 owner、Workspace、capability、URL allowlist、body size 和 timeout；Backend 不得绕过 Controller。
- [ ] Permission 增加 `authorizeRequest`、`authorizeLogin`、`allowSensitiveData`。默认拒绝跨域请求、未授权登录、Cookie/Authorization/Set-Cookie 输出和无限制 response body；body 上限 64 KiB Artifact。
- [ ] 测试非 owner 拒绝、Permission 拒绝后不上游、敏感 header 脱敏、response 超限和 profile Workspace 隔离。
- [ ] 运行 `bun test --cwd packages/nexum-core test/browser-controller.test.ts test/browser-permission.test.ts test/browser-artifact.test.ts` 与 `bun typecheck --cwd packages/nexum-core`，通过后提交：

```bash
git commit -m "feat(core): 增加 Browser 请求诊断和登录态边界"
```

## Task 3: 扩展 Application Browser Tool Runtime

**Files:** `packages/nexum-application/src/browser-tool-runtime.ts`、`packages/nexum-application/src/browser-runtime.ts`、`packages/nexum-application/src/index.ts`、`packages/nexum-application/test/browser-tool-runtime.test.ts`、`packages/nexum-application/test/browser-adapter-selection.test.ts`

- [ ] 映射 `browser_console_messages`→`browser.console.read`、`browser_network_requests`→`browser.network.read`、`browser_request`→`browser.request`、`browser_login`→`browser.auth.login`。
- [ ] Console/Network 默认 limit 100、最大 500；request 必须经过 Controller Permission；login 只接受 `credentialRef`；大结果只返回 Artifact 引用。
- [ ] 测试缺少 capability 时不出现在 definitions，Passthrough 原始名称仍为 `mcp__<server>__<tool>`，不自动转换为 Browser Tool。
- [ ] 运行 `bun test --cwd packages/nexum-application test/browser-tool-runtime.test.ts test/browser-adapter-selection.test.ts test/mcp-tools.test.ts`、`bun typecheck --cwd packages/nexum-application`、`bun run typecheck:tsc --cwd packages/nexum-application`，通过后提交：

```bash
git commit -m "feat(application): 暴露标准 Browser 诊断请求和登录工具"
```

## Task 4: Chrome DevTools Adapter

**Files:** Create `packages/nexum-integrations/src/cdp-browser-adapter.ts`; modify `packages/nexum-integrations/src/cdp-browser.ts` and `packages/nexum-integrations/src/index.ts`; test `packages/nexum-integrations/test/cdp-browser-adapter.test.ts` and `test/remote-browser.test.ts`。

- [ ] 新增 `createCdpBrowserAdapter(options)`，descriptor 使用 `adapterID: "chrome-devtools"`、`modes: ["normalized"]`，复用已有 `createCdpBrowserBackend(transport)`，不复制 Session/Permission。
- [ ] 将 CDP console/network 事件转换为 Protocol 类型，限制数量和字符串长度，失败映射为 `browser_upstream_failed`。
- [ ] Fake transport 覆盖 Registry 选择、session/page、全部基础 action、diagnostics、close 和“不回退本地 Chromium”。
- [ ] 运行 `bun test --cwd packages/nexum-integrations test/cdp-browser-adapter.test.ts test/remote-browser.test.ts`，通过后提交：

```bash
git commit -m "feat(integrations): 增加 Chrome DevTools Browser Adapter"
```

## Task 5: browser-use MCP Adapter

**Files:** Create `packages/nexum-integrations/src/browser-use-mcp-browser.ts`; modify `packages/nexum-integrations/src/index.ts`; test `packages/nexum-integrations/test/browser-use-mcp-browser.test.ts`。

- [ ] 新增 `createBrowserUseMcpBrowserAdapter(options)`，接受 `McpPort`、`serverID`、scope、ArtifactStore 和显式 mapping；只允许已验证的 snapshot/navigate/click/fill/press/screenshot/console/network mapping。
- [ ] 缺失工具只移除对应 capability，不猜测同义工具；unknown MCP tool 不自动转换成标准 Browser Tool。
- [ ] 登录只传 `credentialRef`，Secret boundary 注入实际值；错误摘要只保留 serverID、toolName 和稳定错误码。
- [ ] Fake MCP 覆盖 tools/list、参数映射、snapshot ref、stale observation、bounded console/network、screenshot Artifact、上游失败和 close；通过后提交：

```bash
git commit -m "feat(integrations): 增加 browser-use MCP Adapter"
```

## Task 6: Browserbase Adapter

**Files:** Create `packages/nexum-integrations/src/browserbase-browser.ts`; modify `packages/nexum-integrations/src/index.ts` and `packages/nexum-integrations/src/mcp-auth.ts`; test `packages/nexum-integrations/test/browserbase-browser.test.ts` and `test/mcp.test.ts`。

- [ ] 定义 `BrowserbaseTransport`，只接受 `credentialRef`、region/session options；不接受 API key 明文；Transport 负责创建/关闭远程 session，Adapter 负责映射为 `NexumBrowserBackend`。
- [ ] Runtime close、Session delete、Browser owner cleanup 都关闭 Browserbase session；创建失败返回 `browser_upstream_failed`，禁止自动降级。
- [ ] Fake transport 覆盖 credentialRef、create/close、ownership、diagnostics、timeout、失败、幂等 cleanup 和 API key 脱敏。
- [ ] 运行 `bun test --cwd packages/nexum-integrations test/browserbase-browser.test.ts test/mcp.test.ts`，通过后提交：

```bash
git commit -m "feat(integrations): 增加 Browserbase Browser Adapter"
```

## Task 7: 跨 Provider Conformance Suite

**Files:** Create `packages/nexum-integrations/test/browser-adapter-conformance.ts` and `test/browser-adapter-conformance.test.ts`; modify `packages/nexum-integrations/test/playwright-mcp-browser.test.ts`、`packages/nexum-application/test/browser-adapter-selection.test.ts`、`packages/nexum-core/test/browser-adapter-registry.test.ts`。

- [ ] 建立统一 fixture `{ adapter, backend, transport, calls }`，执行 registry select → session → page → snapshot → action → diagnostics → close。
- [ ] 对 Playwright MCP、Chrome DevTools、browser-use、Browserbase 验证：capability/definitions 一致、stale observation 不调用上游、owner cleanup 有序、失败不 fallback。
- [ ] 用未知工具 Fake MCP 验证 Passthrough 按 serverID/scope 工作，Normalized 不自动转换，Browser 未配置时不进目录。
- [ ] 运行 Core/Application/Integration focused tests，全部通过后提交：

```bash
git commit -m "test(browser): 增加跨 Provider Browser 契约测试"
```

## Task 8: 清理 Application 全量测试失败

**Files:** 失败的 Web binding 测试文件；`packages/nexum-application/test/local-fork-adapter.test.ts`；仅在根因确认后修改对应 Runtime/Agent lifecycle 实现。

- [ ] 复现：`bun test --cwd packages/nexum-application test/runtime.test.ts -t "Session Web binding participates in Permission and ToolPort execution"` 与 `bun test --cwd packages/nexum-application test/local-fork-adapter.test.ts`。
- [ ] 定位 Web timeout 是 Permission reply、Tool execute、event delivery 还是 Promise settle；修复真实链路，不得延长 timeout、skip 测试或 mock 全局对象。
- [ ] 确认 `subagent.review.ready` 是产品要求还是重复事件：要求则更新事件规范/期望顺序，否则修复发布边界并验证父 Session result 通知。
- [ ] 运行 `bun test --cwd packages/nexum-application`，预期 0 failures；不能把两项失败继续标记为既有问题。

## Task 9: 文档、审计和归档

**Files:** `docs/capabilities/browser.zh-CN.md`、`docs/capabilities/mcp.zh-CN.md`、`docs/modules/nexum-core.zh-CN.md`、`docs/modules/nexum-integrations.zh-CN.md`、`packages/nexum-application/README.zh-CN.md`、`docs/superpowers/reviews/2026-12-29-browser-provider-completion-audit.md`。

- [ ] 分别说明 Browser 默认关闭、三个 Normalized Adapter、任意 MCP Passthrough、credentialRef 登录、Network/Console 脱敏、response Artifact 引用和无隐式 fallback。
- [ ] 运行 `bun run verify:docs`、`bun run check`、四个受影响包的全量测试；若修改 Protocol/Server `HttpApi`，从 `packages/client` 运行 `bun run generate`，不得手改生成文件。
- [ ] 执行 `git diff --check`、凭据路径扫描和敏感字段扫描；确认命中只存在于字段名/脱敏逻辑/fixture，确认 Core 不导入 Playwright/MCP/Browserbase SDK。
- [ ] 执行 `openspec validate <change-name> --strict`、归档 OpenSpec，确认归档 tasks 无未完成 checkbox、`git status --short` 为空。

## 最终验收标准

- [ ] Browser 未配置时不创建 Browser、Provider、MCP 连接，也不增加模型工具。
- [ ] `chrome-devtools`、`browser-use`、`browserbase` 可通过 Registry 进入 Normalized Mode。
- [ ] 任意未适配 MCP 可通过 Passthrough 使用，不能被自动伪装成标准 Browser Tool。
- [ ] Network/Console 结果有界、脱敏、可审计；`browser_request` 受 URL/method/body/timeout/Permission 约束。
- [ ] `browser_login` 只使用 credentialRef；密码、Cookie、token 不进入模型、事件、日志或普通 ToolResult。
- [ ] Profile/Cookie/Storage 不跨 Workspace 隐式共享，Session delete 和 Runtime close 释放远程 Provider 资源。
- [ ] Application 全量测试 0 failures，且 Protocol/Core/Application/Integration focused tests、`bun run check`、`bun run verify:docs`、OpenSpec strict validation 全部通过。
