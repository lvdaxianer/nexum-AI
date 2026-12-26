# Tasks

## 1. Permission 自动授权与挂起结算

- [x] 1.1 先补充 Core Permission Broker 回归测试：覆盖 Goal 模式下 `ask`、`deny`、`requiresExplicitConsent` 均直接 `allow`，普通模式保持原行为；验证：新增测试在现实现上按预期失败
- [x] 1.2 实现 Goal 模式 Permission 短路和 pending activation：不写永久策略，已有 pending 以 allow-once 结算并恢复等待工具；验证：Permission 测试通过且 interaction record 被删除

## 2. Question 自动回答与挂起结算

- [x] 2.1 先补充 Question Port 测试：推荐项、多选推荐项、无推荐回退首项、普通模式人工等待；验证：新增测试在现实现上按预期失败
- [x] 2.2 实现 Question 推荐选择和 pending activation，并接入 Application 的 Goal 模式切换；验证：Question 测试通过，已有 pending 自动返回结构化答案
- [x] 2.3 在 Server Goal 模式更新路径接入自定义 Permission/Question 端口 activation；验证：HTTP 更新成功后不会遗留同 Session pending 交互

## 3. Goal 完成门禁

- [x] 3.1 先补充 Coding Loop/Goal 测试：模型自述完成但 verifier 未通过时不能完成，verifier 通过才允许完成；无显式条件时记录 inferred；验证：测试在现实现上按预期失败
- [x] 3.2 增加可选 Goal verifier 端口并接入 `beforeTerminal("completed")`，处理 passed/incomplete/failed 和 caller-safe 摘要；验证：Loop、Goal Store 和恢复路径测试通过
- [x] 3.3 更新 Goal 模式提示和 API 行为文档，说明“默认同意”不等于绕过 OS/沙箱，“完成”必须有验证证据；验证：文档与实现/测试一致

## 4. 集成验证与交付

- [x] 4.1 运行受影响包测试、包级 typecheck 和根 `bun run check`；验证：全部命令通过
- [x] 4.2 运行 `openspec validate goal-mode-autonomous-approval --strict`、`git diff --check` 和代码审查；验证：OpenSpec、审查报告和工作树无未解释问题
- [ ] 4.3 按任务分支提交、合并回 `develop`，归档 OpenSpec change 并验证归档后的规格完整；验证：集成分支包含全部提交且 worktree 清理完成

## Workflow follow-up

- 每个实现任务使用独立 task worktree，先 RED 再 GREEN，再进入代码审查和集成验证。
