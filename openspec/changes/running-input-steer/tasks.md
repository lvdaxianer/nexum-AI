# Implementation Tasks

## 1. Expose steer admission through the surface adapter

- [x] 1.1 增加失败的 adapter 测试，证明 `steerMessage` 将同样的标准化聊天 payload 发送到 Session steer endpoint；确认实现前 focused adapter 测试确实失败。
- [x] 1.2 实现默认 adapter 的 steer 操作并更新 adapter contract fixture；确认 focused adapter 测试通过。

## 2. Route running composer submissions to steer

- [x] 2.1 增加失败的 ChatSurface admission 测试，覆盖 `running`/`retrying` 可 steer、idle 状态走普通 prompt、权限/问题状态阻断；确认实现前 focused ChatSurface 测试确实失败。
- [x] 2.2 实现 admission 路由；steer 时保留活动运行状态，失败时恢复草稿；确认 focused ChatSurface 测试通过。
- [x] 2.3 增加 steer placeholder、提交反馈和 adapter 不支持错误的多语言文案；确认 i18n 测试通过。

## 3. Verification and delivery

- [x] 3.1 运行 focused adapter/ChatSurface 测试和包级 typecheck；确认所有受影响的包通过，且没有修改 public HTTP protocol。
- [x] 3.2 从仓库根目录运行 repository check；确认 lint 和 type-check 成功完成。
- [ ] 3.3 对真实运行中的 Session 做浏览器回归：提交长任务，在运行期间输入方向调整，确认无需刷新或等待首轮结束即可 admission。
- [ ] 3.4 对比 `multilingual-docs` 复核 diff，用证据更新 OpenSpec 任务勾选，并使用 conventional commit message 提交完成的修改。

## 4. Integration follow-up

- [ ] 4.1 使用 non-fast-forward merge 将已验证的 task branch 合并到 `multilingual-docs`，确认 merge commit 包含实现。
- [ ] 4.2 只有在 integration checkout clean 且 merge ancestry 验证通过后，才删除已完成的 task worktree 和本地 task branch。
