# Tasks

## 1. Core heartbeat 与 deadline 回归

- [x] 1.1 为 heartbeat 增加 stop 后不再发布、等待 in-flight publish、publish rejection 不冒泡的真实实现测试
- [x] 1.2 修改 `packages/nexum-core/src/index.ts` 的 heartbeat，使 stop 成为可等待且幂等的 barrier，并在模型步骤 `finally` 中等待 stop；验证 run terminal 事件后不再出现 `assistant.thinking`
- [x] 1.3 仓库没有自有 `deadline - monotonicTime()` 实现；Playwright 已升级到 1.65.2，静态搜索确认源码和锁文件不再引用 1.60.0。无需新增重复的浏览器 deadline 封装。

## 2. ChatSurface 终态状态机

- [x] 2.1 增加 `run.completed` 后迟到 `assistant.thinking` 以及 failed/cancelled 后迟到活动事件的状态测试
- [x] 2.2 修改 `packages/nexum-chat-surface/src/chat-surface.tsx`，统一识别 run-level terminal 事件并冻结 completed/failed/cancelled，验证终态状态不会被 thinking/reasoning/text/tool 事件改回 running

## 3. Client HTTP 响应错误解析

- [x] 3.1 在 `packages/nexum-client/test/client.test.ts` 增加 502/504 HTML、畸形 JSON 和合法 JSON errorCode/message 的回归测试
- [x] 3.2 修改 `packages/nexum-client/src/index.ts`，新增 Content-Type 感知的文本解析并让 `requestJson`、`requestEvents` 共用稳定非 2xx 错误映射；验证 HTML 错误不再抛 `SyntaxError` 且 JSON 字段保留

## 4. Playwright 依赖与发布构建

- [x] 4.1 将 root catalog、integrations 直接依赖和 `script/build-nexum.ts` 生成 manifest 的 Playwright 版本统一为 1.65.2，并更新 `bun.lock`；验证 manifests 和 lockfile 不含 1.60.0

## 5. 集成验证

- [x] 5.1 运行受影响 package 的 unit tests 和 typecheck，修复回归并确认 focused tests 全部通过
- [x] 5.2 运行根 `bun run check`、`bun run build`、`npm ls playwright playwright-core`，并检查构建产物 manifest、事件顺序和 `git diff --check`

## Workflow follow-up

- 在代码审查、领域审查、TDD 与全量验证通过后标记任务完成并提交。
- 将 OpenSpec change 归档到 `openspec/changes/archive/`，再合并任务分支到 `develop`。
- 发布操作待修复验证完成后单独确认，不在本任务中执行 npm publish。
