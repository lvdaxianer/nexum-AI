# Tasks

## 1. Prompt queue / steer / cancel

- [x] 1.1 在 Core、Protocol、Server 和 Client 中定义稳定 `promptID`、Prompt lifecycle、queue admission、steer/cancel 和 caller-safe error contract；为重复 admission、FIFO delivery、safe-boundary steer 和 queued cancel 增加 focused tests，并验证相关 package 的 `bun test` 与 `bun typecheck` 通过。

## 2. Durable execution journal

- [x] 2.1 在现有 EventSink、EventHub 和 ExecutionStore 之上实现版本化 durable fact journal、replay projection、corruption handling 和 safe-boundary recovery；覆盖重启恢复、幂等 terminal settlement、旧版本迁移和敏感字段过滤测试，并验证 `bun run check` 的相关包检查通过。

## 3. 子代理 workspace 隔离

- [x] 3.1 为子代理引入 workspace identity、独立目录/worktree 生命周期、cleanup 状态和恢复语义；覆盖并发子代理不互相覆盖、创建失败不留活动 child、重复清理和父终态收敛测试，并更新子代理 API 文档。

## 4. Goal object 生命周期

- [x] 4.1 将 Goal object 与 `goalMode` 权限策略分离，增加持久化 lifecycle、pause/resume/replace/cancel、success criteria、验证证据和 recovery 关联；覆盖验证失败不完成、重启恢复和并发 Goal 防护测试，并更新 ChatSurface Goal 状态交互。

## 5. Skill / Plugin / MCP manifest + trust

- [x] 5.1 统一 Skill、Plugin、MCP 的 manifest、来源 digest、能力声明、trust 状态和 Session version pinning；覆盖 unknown/changed digest/blocked activation/Permission Broker 仍生效的测试，并更新 capability registry 与管理 API 文档。

## 6. Remote event + interaction protocol

- [x] 6.1 统一 Web、CLI、ACP 的 event cursor、Prompt/Goal/Permission/Question interaction request-reply、重连和幂等响应语义；覆盖 cursor recovery、pending interaction replay、重复 reply 和 transport failure 不改变 Session 终态的测试，公开 API 变更后从 `packages/client` 运行 `bun run generate`。

## 7. Integration verification

- [x] 7.1 在 `agent-runtime` 集成分支完成六项能力的跨包回归、OpenSpec 验证、计划一致性审计、代码审查和安全/可靠性审计；运行受影响 package 测试、根目录 `bun run check`，确认 `feature-model-pools` 无变更且所有任务提交都已合并到 `agent-runtime`。

## Workflow follow-up

- 每个任务从 `agent-runtime` 最新合并点创建独立 task worktree，完成测试、审查、审计和 conventional commit 后合并回 `agent-runtime`。
- 公开 Protocol 或 Server HttpApi 变化时，先更新 Protocol/Server，再运行 `cd packages/client && bun run generate`，不得手工修改生成文件。
- OpenSpec 验证通过且所有任务完成后，按项目流程归档 change，并再次验证 `agent-runtime` 包含全部合并结果。
