# Browser Batch Scheduler 最终审计

日期：2026-12-31
OpenSpec：`browser-batch-scheduler`
范围：Core 调度器、Application `browser_inspect_batch`、Protocol 契约与 Browser Runtime 文档

## 结论

通过。批处理只处理独立 URL 的 `navigate -> observe` 巡检，不把点击、填写、按键、登录或请求等依赖动态 observation 的状态型操作合并进去。Browser Runtime 默认保持原有工具目录；只有显式配置能力集合且同时包含 `browser.navigate` 与 `browser.observe` 时，才暴露 `browser_inspect_batch`。

## 需求证据

| 需求 | 实现 | 测试/验证 |
| --- | --- | --- |
| 有界批次与多批次继续执行 | `packages/nexum-core/src/browser-batch.ts`：默认 2 项、6000ms、8 admission cost；按序跨批次执行 | `packages/nexum-core/test/browser-batch.test.ts`：时间预算、动作预算、多批次、单调时钟 |
| admission cost 与 retry 隔离 | Core 调度器只在逻辑项首次接纳时计费；重试只作用于失败项 | Core 测试覆盖 retry、retry cost、不重放已完成项 |
| 逐项结果、部分成功、pending 与有界错误 | Protocol `BrowserInspectBatch*` 类型；Application 映射 `completed/failed/pending` 和整体状态 | Application 测试覆盖部分失败、URL 边界与敏感信息清理 |
| 能力门控 | `browser_inspect_batch` 要求 `browser.navigate` + `browser.observe`，且必须显式传入能力配置 | Application 测试覆盖完整能力、observe-only、navigate-only 和 unsupported |
| 取消和不可重试错误 | Tool Runtime 在异步边界检查 AbortSignal；权限/控制器错误不自动重试 | Core/Application focused tests 通过 |
| 导航后的页面状态 | Controller 更新 Page URL 并发布 `browser.page.navigated` | Browser Controller 测试通过 |
| 状态型操作保持单步 | Browser Tool 定义和文档明确要求 observationID/revision；批处理描述排除状态型操作 | Application regression tests + Core Controller stale observation test |

## 验证记录

- `bun test test/browser-runtime.test.ts`（`packages/nexum-protocol`）：5 passed。
- `bun test test/browser-batch.test.ts test/browser-controller.test.ts`（`packages/nexum-core`）：22 passed。
- `bun test test/browser-tool-runtime.test.ts`（`packages/nexum-application`）：7 passed。
- `bun test test/browser-adapter-conformance.test.ts test/playwright-mcp-browser.test.ts`（`packages/nexum-integrations`）：2 passed。
- `bun run check`（仓库根目录）：18/18 packages successful。
- `openspec validate browser-batch-scheduler --strict`：valid。
- `git diff --check`：通过。

## 公开文档

- [`docs/capabilities/browser.zh-CN.md`](../../capabilities/browser.zh-CN.md) 说明批次预算、逐项结果、能力门控和状态型操作边界。
- [`docs/modules/nexum-core.zh-CN.md`](../../modules/nexum-core.zh-CN.md) 说明 Core 调度器职责。
- [`docs/modules/nexum-application.zh-CN.md`](../../modules/nexum-application.zh-CN.md) 说明 Tool catalog、批处理结果和生命周期边界。

## 审计结果

- OpenSpec 的全部需求和场景均能映射到实现与测试证据。
- Application、Protocol、Core 和 Integrations 的相关 focused tests 均通过。
- 根级 lint/typecheck 通过，没有发现本 change 引入的未解决错误。
- Task 3 已折叠为单一完成项 `3.1`；change 可进入归档流程。
