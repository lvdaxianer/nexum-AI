# Tasks

## 1. 协议契约与模块边界

- [x] 1.1 在 `nexum-protocol` 定义 AgentDescriptor、AgentRole、AgentCapability、AgentTask、AgentDispatch、AgentArtifact、AgentBinding、AgentEvent 和 Adapter 错误契约，并补充协议单元测试；验证 `packages/nexum-protocol` focused tests 与 typecheck 通过。
- [x] 1.2 在架构文档中记录 Protocol/Core/Server/Adapter 依赖方向、厂商隔离规则和 Provider Session 与 Nexum Task 的边界；验证模块边界文档包含新契约和禁止依赖项。

## 2. Registry 与本地 fork 兼容

- [x] 2.1 在 Core 增加 Agent Registry、显式 Adapter 解析和 Agent Descriptor 查询端口；验证未知 Adapter、协议不匹配和禁用 Adapter 的稳定错误测试通过。
- [x] 2.2 将现有 subAgent fork 包装为 `LocalForkAdapter`，保持父子 Session、权限、结果通知和并发语义；验证现有 subagent tests 与新增 LocalForkAdapter tests 通过。
- [x] 2.3 将 Adapter/Registry 通过 Application/Server 组合层注入，不让 Core 导入具体供应商模块；验证 `bun typecheck` 在 `packages/nexum-core`、`packages/nexum-application` 和 `packages/nexum-server` 通过。

## 3. 统一事件与消息回传

- [x] 3.1 实现 AgentSession 事件归一化和安全关联字段，支持文本增量、工具、计划、问题、审批、完成和失败；验证 FakeAdapter 事件顺序、唯一终态和错误分类测试通过。
- [x] 3.2 将统一 AgentEvent 投影到现有 `subagent.*` 事件、父 Session 安全摘要和 ChatSurface 展示模型；验证消息增量实时展示、result.ready 回传和终态展示测试通过。
- [x] 3.3 为增量消息增加有界合并、事件去重和持久化边界；验证高频 delta 不产生重复终态且事件计数保持在测试阈值内。

## 4. 外部 Agent 注册与 HTTP Adapter

- [x] 4.1 增加实验性 Agent 注册/查询/健康检查 API，保存协议、endpoint、角色、能力和 authRef，不保存凭证值；验证对应 `apis/<module>.md`、Server API tests 和 `packages/client` 生成结果。
- [x] 4.2 实现 HttpAgentAdapter 的请求 ID、delivery/idempotency key、超时、有限重试、事件流和安全错误映射；验证 mock HTTP Agent 的重复投递、断线恢复和凭证脱敏测试通过。
- [x] 4.3 支持外部 Agent 注册的启用/禁用和能力快照，并与 Agent Registry 集成；验证禁用 Agent 不可被选择或启动。

## 5. Codex Adapter

- [x] 5.1 实现 Codex app-server 启动、JSON-RPC 请求/通知读取和 Provider Session binding；验证 scripted Codex fixture 能完成 initialize、thread/start、turn 和结构化事件。
- [x] 5.2 将 Codex agent message、tool、plan、command output、diff、question 和 turn completion 映射到统一 AgentEvent；验证文本增量、工具状态、审批和结果回传 tests 通过。
- [x] 5.3 实现 Codex thread resume/fork、最后接受 turn 记录和失败恢复；验证进程重启不重复 prompt，resume 失败时使用 checkpoint 创建新会话。

## 6. Claude Adapter

- [x] 6.1 实现 Claude SDK/stream-json 的受管进程启动、输入发送和输出读取；验证 scripted Claude fixture 的启动、文本流、工具和完成事件通过。
- [x] 6.2 映射 Claude permission、AskUserQuestion、subagent 和 failure 事件到统一协议，并保持现有父 Session 的安全摘要；验证交互事件和终态幂等测试通过。
- [x] 6.3 实现 Claude provider session 的继续、取消和连接断开恢复；验证取消释放进程资源且断线不会伪装为成功完成。

## 7. DeepSeek Adapter

- [x] 7.1 实现 DeepSeek Harness ACP handshake、session prompt 和 ACP update 读取；验证 scripted ACP fixture 的 session 建立和事件归一化。
- [x] 7.2 映射 DeepSeek 文本、工具、问题、计划、模型/effort 和错误事件；验证模型路由和不支持能力的稳定错误测试通过。
- [x] 7.3 实现 DeepSeek session resume/close 和外部认证失败处理；验证认证错误不进入事件正文或日志，且会话可安全重试。

## 8. Agent 角色、能力、评分与模型路由

- [x] 8.1 定义 TaskRequirements、AgentScore、SelectionPolicy 和可解释选择结果；验证角色、能力、认证、权限和健康状态先过滤再评分。
- [x] 8.2 实现 Router 模型输出的结构化解析、Runtime 校验、用户显式选择优先级和 fallback；验证模型提出不可用 Agent 时不得绕过约束。
- [x] 8.3 增加按角色/任务类型/项目维度记录成功率、耗时、重试率的评分端口；验证两个 coding Agent 的选择结果包含稳定原因且默认只启动一个 Agent。

## 9. Task DAG、Dispatch 与 Durable Inbox 协作

- [x] 9.1 实现 Task/Dispatch 状态机和依赖图，支持 pending、ready、running、waiting、completed、failed、blocked 和 cancelled；验证依赖未完成时下游不执行。
- [x] 9.2 实现 Coordinator 的幂等结算、Artifact 保存、下游推进和过期报告拒绝；验证成功、失败、重复完成和重试场景通过。
- [x] 9.3 将 ask/reply、dependency-ready 和控制消息接入 Durable Inbox，支持 ack、重试、顺序和安全边界消费；验证消费者忙碌或重启时消息不丢失、不重复产生副作用。
- [x] 9.4 支持 single、race、ensemble 策略并回传父 Session 安全摘要；验证默认 single、显式 race 的独立 Dispatch 以及父 Agent result.ready 回传。

## 10. Provider Session 恢复与 checkpoint

- [x] 10.1 持久化 AgentBinding、providerSessionId、lastAcceptedInputID、lastSettledTurnID 和 checkpoint，并与现有 execution claim 关联；验证恢复不创建重复用户消息。
- [x] 10.2 实现 continue、resume、clean retry、provider switch 和 race 的恢复策略；验证同一 Provider 优先 resume，切换厂商使用结构化摘要。
- [x] 10.3 增加恢复故障和 attempt budget 测试，确保 Provider Session 丢失时状态可见且不会伪造完成；验证 `packages/nexum-core` 和相关 persistence tests 通过。

## 11. Webhook、状态触发与 reactive wakeup

- [ ] 11.1 增加 webhook/event intake、actor/state change 分类、subject/from 过滤和 delivery ID 幂等；验证重复 delivery 不创建重复 Inbox 或运行，并完成 REST API 文档。
- [ ] 11.2 实现 reactive wakeup allowlist 和不可唤醒 Agent 的 pending Inbox 行为；验证支持的 Agent 最多唤醒一次，不支持的 Agent 不自动执行。
- [ ] 11.3 增加触发失败、目标 Session 不存在、规则冲突和恢复重试测试；验证外部事件不会被静默丢弃或创建隐式 Session。

## 12. Diff Review 反馈与行号重映射

- [ ] 12.1 定义 review_feedback、feedback delivery 和 review 状态协议，绑定文件、base/head revision、行区间、side 和 feedback ID；验证缺失定位信息会被拒绝，并完成 REST API 文档。
- [ ] 12.2 将结构化反馈投递到 Session Inbox/Prompt admission，并映射到 ChatSurface review 面板；验证重复 feedback ID 只处理一次且 Agent 能收到结构化上下文。
- [ ] 12.3 实现基于 diff 文本和上下文的行号重映射，区分 active、stale、ambiguous；验证删除行和多候选映射不会静默指向错误行。

## 13. Fleet 性能门禁与集成验证

- [ ] 13.1 实现使用 FakeAdapter 和隔离存储的多 Workspace/Session 合成 workload，记录事件发布、Store 通知、无效唤醒、重复消费和常驻内存；验证性能测试不会触碰真实凭证、Session 或 Provider。
- [ ] 13.2 实现 PASS(0)、FAIL(1)、INCOMPLETE(2) 的机器可读性能门禁，并在事件/Inbox/调度/SSE 热路径变更时接入 CI；验证缺失指标绝不返回 PASS。
- [ ] 13.3 运行各包 focused tests、相关 package typecheck、`packages/client` codegen（如 public HttpApi 有变化）和根目录 `bun run check`；完成 plan-implementation consistency audit、code-review-spec、per-task audit 和最终文档检查。

## Workflow follow-up

- 每个任务在独立 task worktree 中按 TDD、领域审查、验证、审计和原子提交完成，再合并回 `multi-agent-runtime`。
- 所有任务完成后运行最终审计，验证 OpenSpec 清单、实现、测试和文档一致，再归档 `multi-agent-runtime` change。
