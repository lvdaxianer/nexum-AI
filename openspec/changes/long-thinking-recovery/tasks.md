# Tasks

## 1. 模型流长思考恢复

- [x] 1.1 让首个 reasoning 计为有效增量；持续 reasoning 不设总时长上限，只有 reasoning 流空闲超时才复用一次上下文压缩重试；用模型流测试覆盖持续心跳与被打断两种场景。
- [x] 1.2 修正模型流取消的有界结算和 iterator 清理；用 Provider 忽略 cleanup 的测试验证取消只产生一次终态且不无限等待。

## 2. 子代理与编排取消

- [x] 2.1 让子代理显式取消先落库终态并释放 waiter，再 best-effort 取消 runner；用慢 runner 测试验证 child 不再 active、重复取消幂等。
- [x] 2.2 让父 Session/编排取消不被子任务清理阻塞；用长思考子代理和编排取消测试验证 plan、parent、child 均在有限路径内结算。

## 3. 验证与交付

- [x] 3.1 完成 OpenSpec 严格校验、Core/Application 定向测试、全量 `bun run check` 和 `git diff --check`，并通过代码规范审计。
- [x] 3.2 启动当前工作台执行复杂多子代理任务，验证长思考恢复、取消任务、重复取消和最终页面状态，记录浏览器证据。

## Workflow follow-up

- Archive the change after all tracked tasks and verification gates pass.
