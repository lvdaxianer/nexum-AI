# Tasks

## 1. 聊天时间线收敛

- [x] 1.1 在 `packages/nexum-chat-surface/src/chat-surface.tsx` 中实现实时投影与权威历史的稳定身份匹配，并让终态/重连历史刷新替换已覆盖的实时条目而不是追加重复条目；补充 `packages/nexum-chat-surface/test/chat-projection.test.ts` 的终态回放、重复历史页和附件响应不重复测试。任务边界：只修改 ChatSurface 投影/合并逻辑及其测试；不修改附件协议、Server API 或 resolver。分派：主代理直接执行，因为所有行为集中在同一文件，拆分代理会产生重叠写入和合并风险。验证：在 `packages/nexum-chat-surface` 运行 `bun test test/chat-projection.test.ts`，并确认同一 assistant/tool 逻辑条目只保留一份。

## 2. 逻辑顺序与历史加载

- [x] 2.1 为 ChatItem 增加可比较的逻辑顺序信息，调整实时事件、历史消息、分页加载和恢复的排序与合并，确保用户消息、工具调用、工具结果和 Agent 回复按 sequence/index/run-local order 展示；补充乱序时间戳和分页边界测试。任务边界：只修改 `packages/nexum-chat-surface/src/chat-surface.tsx` 及 `test/chat-projection.test.ts`；不重做 UI 样式或改变公共 API。分派：主代理直接执行，依赖任务 1 的稳定身份收敛且与任务 1 共享核心投影文件。验证：运行同一 ChatSurface 定向测试，并验证不同 `occurredAt` 仍得到稳定逻辑顺序。

## 3. 普通文本附件快速路径

- [x] 3.1 统一客户端和服务端的普通文本扩展名识别，覆盖 HTML、CSS、JavaScript、TypeScript、Vue、Java、Python 等；确保预算内文件直接走有界文本读取，超预算文件继续走附件资源引用；补充客户端附件上下文和服务端解析测试。任务边界：允许修改 `packages/nexum-chat-surface/src/attachment-context.ts`、`packages/nexum-server/src/attachment-parser.ts` 及其对应测试；不修改 CSV/XLSX/PDF resolver 的公共接口。分派：主代理直接执行，改动范围小且需要同时校验两端集合一致。验证：运行两个受影响 package 的定向测试，覆盖 HTML/Vue 快速路径与大文本资源路径。

## 4. 集成验证

- [x] 4.1 完成 OpenSpec 一致性、代码审查和前端交互检查，运行受影响包测试、类型检查及根目录 `bun run check`；验证重复回放、顺序稳定、附件失败可重试和大文件不进入完整 Prompt 上下文。任务边界：只做验证和必要修复，不引入新行为。分派：主代理负责最终审计。验证：所有定向检查和 `bun run check` 通过，且 `openspec validate chat-attachment-reconciliation --strict` 通过。

## Workflow follow-up

- 任务完成后按项目流程逐任务提交并合并回 `develop`。
- 最终审计通过后归档 `chat-attachment-reconciliation` OpenSpec 变更。
