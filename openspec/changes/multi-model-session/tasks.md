# Tasks

## 1. Protocol contract

- [x] 1.1 在 `packages/nexum-protocol` 定义 `NexumModelRole`、双模型目录、Session model bindings、局部更新输入和安全 public model ref；验证 Protocol contract tests 覆盖必选 LLM、可选 multimodal、同一模型双角色和无凭据字段。
- [x] 1.2 扩展 Session、Run lifecycle、model catalog 和错误事件类型，保持旧 `modelSnapshot`/单模型事件字段的兼容读取；验证协议类型检查和事件序列化测试通过。

## 2. Core model runtime

- [x] 2.1 在 `packages/nexum-core` 增加角色感知的模型解析抽象，并将 Coding Loop 的模型入口迁移到按 Run snapshot 解析；验证 Core typecheck 和 resolver unit tests 通过。
- [x] 2.2 将 Session Service 的单模型状态升级为双模型绑定，支持空闲/终态原子局部更新、运行中冲突、历史兼容和安全复制；验证 Session tests 覆盖最后一次选择回显、失败不变和旧记录迁移。
- [x] 2.3 让 Run admission、execution record、Recovery 和 lifecycle event 使用冻结的双模型快照；验证 run lifecycle tests 证明切换不影响活动 Run，Recovery 不读取新默认模型。
- [x] 2.4 让附件解释路径使用 Run 选中的 multimodal snapshot，缺少时按 LLM 能力决定直传或返回 `NEXUM_MULTIMODAL_UNSUPPORTED`；验证 attachment tests 覆盖三条路由且无全局随机 fallback。

## 3. Application model pools

- [x] 3.1 在 `packages/nexum-application` 增加 `llm`/`multimodal` 模型池和默认选择配置，校验池非空、ID 唯一、角色能力和默认值；验证 Application tests 覆盖启动校验和同一 binding 双角色。
- [x] 3.2 用 Application 模型池实现 Core runtime resolver，按安全 snapshot 创建具体 ModelPort，并移除附件解释器的全局动态扫描；验证 integration tests 证明指定 snapshot、adapter/protocol 和 credential 隔离均生效。

## 4. Persistence compatibility

- [x] 4.1 更新 Memory/File/SQLite/Postgres Session 与 Execution 记录的双绑定 round-trip 和旧字段 normalizer；验证各适配器 package tests 覆盖旧 `modelSnapshot`、双绑定、清除 multimodal 和重启恢复。
- [x] 4.2 检查持久化读写的原子边界与并发保护，确保模型切换不会写入半套绑定；验证并发 Session update tests 保留一个完整的成功版本且无凭据泄漏。

## 5. Server API and documentation

- [x] 5.1 在 `packages/nexum-server` 实现模型目录角色信息、Session `modelBindings` 响应和 `PATCH /api/nexum/session/{sessionID}/models`；验证 Server tests 覆盖局部更新、完整校验、409 running、stable errors、旧 alias 和事件 payload。
- [x] 5.2 保留 `PUT /api/nexum/session/{sessionID}/model` 兼容 alias，并同步 capabilities、错误映射和旧客户端响应字段；验证兼容 API tests 证明只更新 LLM 且不改变 multimodal。
- [x] 5.3 更新 `apis/nexum.md` 的模型目录和 Session 模型更新端点，补充请求/响应/错误/鉴权/幂等/示例字段；验证文档覆盖所有受影响 public routes 且 curl 示例与实现一致。
- [x] 5.4 扩展 `POST /api/nexum/session` 接受可选 `goalMode` 布尔值，创建时持久化并回显；验证 `true` 生效、非布尔值返回 400，且 Protocol/Server 文档同步。

## 6. Client and Surface

- [x] 6.1 从协议变更重新生成或同步 `packages/nexum-client`，暴露双模型目录、Session bindings 和模型更新 API；验证 client typecheck 与 API contract tests 通过，禁止手改生成产物（若仓库无生成脚本则记录证据并按现有源码模式更新）。
- [x] 6.2 在 `packages/nexum-surface-adapter` 增加输入框附近的两个独立模型 chip，分别加载和切换 LLM/多模态模型，成功后显示“下次运行生效”；验证 Surface tests 覆盖回显、pending 禁止重复、失败保留旧选择和无多模态空状态。

## 7. Integration verification

- [x] 7.1 运行受影响 package 的 focused tests、`bun run check`、`openspec validate multi-model-session --strict` 和项目文档校验；验证 full diff 的 Protocol/Core/Application/Server/Client 依赖方向、旧 API 兼容和无敏感字段。

## Workflow follow-up

- 在所有任务完成并通过审查后，执行最终 audit、归档 `multi-model-session` OpenSpec，并确认 `feature-model-pools` 已合并回 `develop`。
