# Tasks

## 1. 终态投影去重

- [x] 1.1 在 `packages/nexum-chat-surface/test/chat-projection.test.ts` 增加终态事件顺序、失败/取消、重复重放和不同 runID 的 RED 测试；focused 测试已尝试运行，但被既有 Bun/Solid `jsxDEV` 依赖加载错误阻断。
- [x] 1.2 在 `packages/nexum-chat-surface/src/chat-surface.tsx` 统一四类终态事件的条目 ID，并让后到事件更新已有条目；同时更新迟到思考心跳的终态识别。
- [x] 1.3 已运行纯逻辑回归 18/18、lint 和 `bun build`；ChatSurface focused test 与 package/root typecheck 被既有依赖缺失阻断，未发现本次 diff 的新增类型错误。

## 2. 审计与集成

- [x] 2.1 已运行 OpenSpec strict validate、lint、focused tests 和项目 canonical check；focused TSX 测试受 `solid.js` 缺少 `jsxDEV` 阻断，typecheck 受 `@mdgate/doc`、`@playwright/test`、`vite-plugin-solid` 缺失阻断，均为既有环境问题。
- [x] 2.2 已完成计划一致性、代码审查和前端交互审计：统一终态身份按 runID 去重，失败/取消和不同 runID 保持隔离；未修改协议、后端事件发送或存储边界。
