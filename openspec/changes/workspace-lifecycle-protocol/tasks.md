# Tasks

## 1. 协议与领域状态

- [x] 1.1 在 Core 定义 provider-neutral 的 WorkItem、Mission、ExecutionAttempt、Workspace、ProviderRef、生命周期状态、稳定错误码和状态转换规则；验证：新增 Core 单元测试覆盖合法转换、非法转换和终态不可逆约束
- [x] 1.2 在 Protocol 定义 WorkItem/Workspace 快照、生命周期事件、事件数据映射和 capability 操作；验证：Protocol 测试确认事件集合、数据结构和 correlation 字段完整且可序列化
- [x] 1.3 将 workspace、attempt、mission 和 workItem correlation 加入既有事件摘要；验证：事件测试确认 parent/child/session/workspace ID 不串线

## 2. 持久化与统一生命周期服务

- [x] 2.1 增加 WorkItem、Mission、ExecutionAttempt 和 Workspace Store 端口及内存实现，支持幂等读取、更新和恢复；验证：Store 测试覆盖重复写入、重启快照和不存在资源错误
- [x] 2.2 实现统一 Workspace lifecycle service，负责 provision、inspect、complete、integrate、cleanup 的状态门禁和事件发布；验证：Core/Application 测试覆盖完整状态流和非法操作拒绝
- [x] 2.3 用内置 `todo` 创建 WorkItem 并生成 Mission/Attempt；验证：后端测试能创建 Todo 并得到稳定 ID、初始状态和关联事件

## 3. Git 与非 Git Workspace Provider

- [x] 3.1 将现有目录 workspace manager 适配为 filesystem provider，使用 baseline manifest、独立目录和文件级 integration；验证：真实临时目录测试覆盖创建、修改、应用、冲突和幂等清理
- [x] 3.2 实现 Git provider，使用独立 branch 和真实 `git worktree add`，记录 baseline revision 并支持 integration；验证：真实临时 Git 仓库测试通过 `git worktree list --porcelain` 证明隔离、合并和清理
- [x] 3.3 为两个 Provider 增加失败恢复和 cleanup safety；验证：测试覆盖 checkout/复制失败、dirty workspace、重复 cleanup 和未知归属资源保留

## 4. Subagent 执行接入

- [x] 4.1 让 Subagent Coordinator 通过统一 Workspace lifecycle service 启动 child Session，并保存新的 workspace 快照，同时兼容旧目录 workspace 数据；验证：既有 subagent 测试与新增 Git/filesystem child 测试同时通过
- [x] 4.2 调整 child 终态处理，任务完成后进入 `awaiting_review`，不自动 cleanup；验证：测试确认 child completion 后 workspace 仍存在且发布 review-ready 事件
- [x] 4.3 接入显式 integration 和 cleanup 操作，保持幂等并阻止 dirty/conflicted workspace 被静默删除；验证：测试覆盖成功合并、冲突保留和重启恢复

## 5. Server / Protocol 控制面

- [x] 5.1 增加实验性 WorkItem/Workspace capability、查询与 Todo 创建操作；验证：Server HTTP 测试覆盖输入校验、稳定错误响应和资源查询
- [x] 5.2 增加 integration、cleanup 控制操作和 SSE lifecycle 事件；验证：Server 测试确认事件顺序、traceId、状态变化和重复请求幂等
- [x] 5.3 更新受影响的 REST API 模块文档及多语言协议说明，并补齐实际 `packages/nexum-client` 的 WorkItem/Workspace 协议表面；当前 pure Nexum 仓库已移除旧 `packages/client` 与 codegen，不能伪造不存在的生成链路；验证：客户端协议测试与多语言文档检查通过，未直接编辑生成客户端

## 6. 端到端 Todo 验收

- [x] 6.1 创建 Git Todo 端到端测试：创建任务、启动 Agent、提交修改、review-ready、integration、cleanup；验证：断言完整事件序列和真实 `git worktree list`
- [x] 6.2 创建非 Git Todo 端到端测试：创建任务、独立目录修改、文件级 integration、cleanup；验证：断言与 Git 流程相同的协议事件和最终文件结果
- [ ] 6.3 运行受影响包测试、类型检查、`bun run check` 和 `openspec validate workspace-lifecycle-protocol --strict`；验证：所有命令通过且集成分支包含所有已完成任务（待任务分支合并后在集成分支复跑根级检查）

## Workflow follow-up

- 通过每个任务的 per-task audit 后，按 `SOURCE_BRANCH=multilingual-docs` 合并任务分支并执行 worktree closure gate。
- 完成最终审计后归档 OpenSpec change，并验证 `multilingual-docs` 干净且包含全部任务提交。
