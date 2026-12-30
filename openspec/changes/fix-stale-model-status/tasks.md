# Tasks

## 1. 锁定回归行为

- [x] 1.1 在 `chat-projection.test.ts` 增加 `recovery_waiting` 投影测试；测试入口当前被既有 Bun/Solid `jsxDEV` 加载错误阻塞，已用同一构建产物的行为脚本确认修复前后状态差异

## 2. 修复运行项收敛

- [x] 2.1 扩展 `chat-surface.tsx` 的运行项结算逻辑，使 `recovery_waiting` 将同一 run 的模型尝试、重试、思考和助手项标记为 `waiting`，并用构建产物行为脚本验证通过
- [x] 2.2 验证正常 `completed`、`failed`、`cancelled` 投影和恢复提示没有回归，运行 ChatSurface 相关纯函数测试

## 3. 审计与交付

- [x] 3.1 运行受影响包的类型检查、构建和可执行测试，记录既有环境阻塞项并确认本次测试结果；构建、20 个相关纯函数测试和构建产物行为验证通过，类型检查被既有缺失依赖 `@mdgate/doc`、`@playwright/test`、`vite-plugin-solid` 阻塞
- [x] 3.2 运行 OpenSpec 校验、代码审查和最终 diff 检查，确认仅修改目标投影、测试和变更文档

## Workflow follow-up

- 任务通过验证、审计并提交后，合并回 `develop`，再归档 OpenSpec change。
