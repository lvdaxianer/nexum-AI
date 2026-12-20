# Tasks

## 1. Browser Protocol

- [x] 1.1 在 `packages/nexum-protocol/src/browser-runtime.ts` 定义 Browser Backend、Session、Page、Observation、ElementRef、Action、ActionResult、Diagnostic、Artifact 和稳定错误码，并在 `packages/nexum-protocol/src/index.ts` 导出；通过 `packages/nexum-protocol` 的 typecheck 验证公共类型可被下游引用。
- [x] 1.2 为 observation revision、Browser ownership、headed/headless capabilities、Browser lifecycle events 和 generic Agent Tool contract 增加协议测试；运行 `bun test test/browser-runtime.test.ts` 验证合法对象和错误码边界。

## 2. Core Browser State and Security

- [x] 2.1 创建 `packages/nexum-core/src/browser-port.ts`、`browser-session.ts` 和 `browser-controller.ts`，实现 Session/Page 生命周期、Workspace/Session ownership、observation revision 和 stale action 拒绝；先写 `packages/nexum-core/test/browser-controller.test.ts` 的失败测试，再运行该测试确认 RED/GREEN。
- [x] 2.2 创建 `packages/nexum-core/src/browser-permission.ts` 和 `browser-artifact.ts`，实现导航域名、下载、Profile/Storage、诊断操作的显式策略以及 bounded Artifact 引用；运行 `packages/nexum-core/test/browser-permission.test.ts` 和 `browser-artifact.test.ts` 验证拒绝、截断和凭证不泄漏。
- [x] 2.3 创建 `packages/nexum-core/src/browser-events.ts`，把 Session/Page/Observation/Action/Diagnostic/Artifact 生命周期发布到 `EventSink`，保留 Session、Workspace、Task、Dispatch、trace 关联；运行 Core Browser 测试验证事件顺序和幂等 action 不重复执行。

## 3. Playwright Browser Adapter

- [x] 3.1 在 `packages/nexum-integrations/src/playwright-browser.ts` 实现 headed-local/headless-local Backend，完成 BrowserPort 到 Playwright Context/Page 的映射，并在 `packages/nexum-integrations/src/index.ts` 导出；运行 integrations typecheck 验证 Core 不出现 Playwright 类型依赖。
- [x] 3.2 使用本地测试 HTML fixture 编写 `packages/nexum-integrations/test/playwright-browser.test.ts`，覆盖 navigate、observe、click、fill、press、scroll、wait、screenshot 和 stale reference；运行该测试在 headless 模式下通过，headed 模式使用显式环境开关运行。
- [x] 3.3 在 Playwright Adapter 中加入 Console、基础 Network failure、DOM、Accessibility Tree 和 Screenshot Artifact capture，并验证响应体和凭证不会进入普通事件；运行 integrations diagnostics tests 验证事件只携带 Artifact reference。

## 4. Application and Agent Tool Bridge

- [x] 4.1 在 `packages/nexum-application/src/browser-runtime.ts` 组合 BrowserPort、BrowserController、Permission、Artifact 和 EventSink，并在 `packages/nexum-application/src/index.ts` 暴露可选 Browser Runtime 配置；运行 Application composition test 验证未配置 Browser 时现有 Runtime 行为不变。
- [x] 4.2 在 `packages/nexum-application/src/browser-tool-runtime.ts` 将 browser_snapshot、browser_navigate、browser_click、browser_fill、browser_press、browser_scroll、browser_wait 和 browser_screenshot 注册到 Session Tool Runtime；运行 `browser-tool-runtime.test.ts` 验证 Session 隔离、缺失能力拒绝和 Tool catalog 更新。
- [x] 4.3 在 `packages/nexum-cli/src/commands/browser.ts` 增加面向外部 CLI Agent 的 JSON Browser 命令桥，复用 Browser Tool contract 而不直接暴露 Playwright；运行 CLI command tests 验证 snapshot → action → snapshot 的 JSON 输出和 stale error。

## 5. Event and ChatSurface Integration

- [x] 5.1 在 `packages/nexum-core/src/browser-event-projector.ts` 将 Browser events 投影为 Runtime/ChatSurface 可消费的活动、诊断和 Artifact 事件，并保留 correlation fields；运行 projector tests 验证 action started/completed、console error 和 screenshot artifact 的事件顺序。
- [x] 5.2 在 `packages/nexum-chat-surface` 的现有事件渲染入口加入 Browser activity、Console/Network diagnostic、Screenshot/DOM Artifact 展示，避免把大内容直接渲染到普通消息；运行 ChatSurface tests 验证正常、空状态、错误和长内容截断状态。
- [x] 5.3 增加 Codex Adapter 端到端测试：`Codex Adapter → Browser Tool → Playwright Browser → Browser Event → ChatSurface Event`，验证 Codex 不需要导入 Playwright 类型且动作结果可以回传展示；运行 integrations/application focused tests 验证完整链路。

## 6. Browser API and Remote Boundary

- [x] 6.1 在 `packages/nexum-server/src/index.ts` 增加 experimental Browser Session/Page/Observation/Action/Screenshot API，并复用 Server auth、Session ownership、idempotency 和稳定错误响应；运行 Server Browser API tests 验证未授权 Session、stale action 和安全 Artifact response。
- [x] 6.2 在 `packages/nexum-client` 按仓库实际生成流程更新公共 API 类型；先确认当前客户端生成脚本和包路径，再运行对应生成命令及 client typecheck，不直接编辑生成文件。
- [x] 6.3 创建 `packages/nexum-integrations/src/cdp-browser.ts` 和 `remote-browser.ts` 的可替换 Transport 边界，至少实现 capability advertisement、Session ownership 和断线错误映射；运行 remote boundary tests 验证远程 Workspace 不会回退到本地 Browser。

## 7. Design Mode and Advanced Diagnostics

- [x] 7.1 创建 `packages/nexum-core/src/browser-annotation.ts` 和对应测试，实现元素 HTML、computed CSS、局部 Screenshot、可选 source-map location 和用户 note 的结构化 Annotation。
- [x] 7.2 将 Browser Annotation 作为结构化 Inbox/Prompt attachment 发送给 Agent，发送后只清理已发送 annotation；运行 annotation tests 验证刷新恢复、批量标注、取消发送和敏感字段过滤。
- [x] 7.3 增加 trace、network capture、console aggregation 和 debug bundle 导出，验证高频诊断有界、Artifact 可恢复、Runtime close 能释放 Browser Context/Page/Process；运行 diagnostics lifecycle tests 验证无资源泄漏。

## 8. Integration Verification and Documentation

- [x] 8.1 更新 `docs/modules/nexum-core.zh-CN.md`、`packages/nexum-core/README.zh-CN.md` 和相关 CLI 文档，说明 BrowserPort 分层、headed/headless 选择、权限和 Agent 调用流程；验证文档命令与实际 CLI 输出一致。
- [x] 8.2 运行 Browser 相关 Core、Integrations、Application、Server 和 Client focused tests，并运行各受影响 package 的 `bun typecheck`；记录失败基线与新增失败的区别。Browser focused tests 和 8 个受影响 package 的 typecheck 均通过；Server 全量既有测试中 `completes a function-calling task after an allow-once permission reply` 仍因全局 skill catalog system message 导致精确消息断言失败，本次未修改该测试或相关逻辑。
- [x] 8.3 从 `browser-runtime` 根目录运行 `bun run check`，运行 `openspec validate browser-runtime --strict`，检查原始工作区仍干净，并完成代码审查、性能门禁和 Browser Session 资源回收验证。根目录 check、严格校验、Runtime close 资源回收测试均通过，原始工作区保持干净。

## Workflow follow-up

- 所有实现任务完成并通过验证后，归档 `browser-runtime` OpenSpec change。
- 归档后重新验证归档结果，并确认 `browser-runtime` 集成分支包含全部任务提交。
