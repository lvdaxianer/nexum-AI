当前任务经过需求编排分析：
任务复杂度：高
任务摘要：在已有 Nexum WorkOS 基线（Java API 64 表/119 端点、Node Worker、React Web、V1-V19 迁移）之上，补齐第 31-53 章中缺失且可端到端验证的四个企业域：客户服务台与 SLA、风险与合规、资产与配置、集成平台与 Webhook，并落地对应前端工作台与 Node 异步执行器，最后以真实构建、迁移、启动和 HTTP 端到端完成验证。
核心目标：
- 服务台域：客户/联系人/合同/工单/SLA 策略与 SLA 事件的真实持久化、状态机、分派与满意度闭环
- 风险合规域：风险登记册、控制项、合规证据（含哈希与锁定）与访问复核数据模型和接口
- 资产配置域：资产生命周期、配置项关系（含删除前生产依赖检查）、许可证与证书到期提醒数据
- 集成平台域：OAuth 应用、API Key（仅展示一次）、Webhook 订阅与投递记录、失败重试与死信重放
- 前端：四个新工作台页面接入真实 API，覆盖加载/空/错误/无权限/冲突状态并纳入导航
- Node Worker：SLA 计时与超时升级、Webhook 投递重试与死信队列，保证幂等与可恢复
- 交付：Java 编译与串行集成测试、前端类型检查与构建、真实服务启动与健康检查、真实 HTTP 端到端场景
任务约束：
- 不得使用 mock、静态 JSON 或假 API 冒充能力；所有断言必须基于真实 PostgreSQL 与真实 HTTP
- 遵守 workos/docs/agent-contract.md：子 Agent 不执行 mvn test，只执行 build-lock.sh 编译；测试由主 Agent 串行执行
- 租户边界：所有新表必须带 organization_id，所有查询强制注入组织条件，禁止按 ID 跨租户读取
- 迁移编号固定分配 V20 服务台、V21 风险合规、V22 资产配置、V23 集成平台，禁止子 Agent 自行改号
- 权限复用 security/Perm.java 已存在的 ticket./risk./asset. 常量，禁止子 Agent 修改 Perm.java、pom.xml 与共享 common 包
- 文件所有权：每个子 Agent 只允许写自己的领域包、自己的迁移文件和自己的测试目录；前端与 node-worker 由独立子 Agent 独占
- 状态机必须在后端领域服务内校验，前端不得直接拼接状态字符串；写操作需审计日志与幂等键
- 高风险动作（生产变更、删除、导出、密钥展示）必须保留权限校验与审计记录
分析假设：
- workos 目录是当前唯一实现基线，Git 未跟踪但结构与迁移历史一致，直接在其上增量开发
- 本地 PostgreSQL 容器 workos-db（35432）与测试库 workos_test 可用，Flyway 历史连续（1-10,13,17,18,19），新迁移从 V20 起
- Node Worker 通过 node-worker/src/jobs 目录扩展定时任务，SSE 与健康检查已存在可复用
- 前端为 React + Vite + react-router，路由与导航集中在 web/src/App.tsx 与 web/src/api.ts，需由单一代理独占以避免冲突
交付物：
- V20__service_desk.sql ~ V23__integration_platform.sql 四个迁移脚本（含索引、唯一约束、软删除、审计字段）
- com.nexum.workos.servicedesk / riskcompliance / assetregistry / integration 四个领域包（Controller + Service）
- 四组集成测试（真实 PostgreSQL，覆盖租户隔离、状态机、幂等、权限拒绝）
- web/src/pages 下 ServiceDesk、RiskCompliance、AssetRegistry、IntegrationCenter 四个页面及路由与导航
- node-worker/src/jobs 下 SLA 计时/升级与 Webhook 投递/重试/死信任务
- artifacts/orchestration 下的编排结果、委派记录与子代理执行证据
- 交付报告：完成矩阵、验证命令与结果、已知限制与未完成项
建议任务：
T1：服务台域数据模型与迁移 - 设计并落地 customer_account、customer_contact、service_contract、sla_policy、support_ticket、sla_event 六张表，含组织边界、唯一约束、索引、软删除与审计字段。；优先级：critical；可并行；输入：需求第 36 章、V19 迁移风格、ApiTestBase 清理清单；输出：V20__service_desk.sql；验收：六张表创建成功且带 organization_id、工单编号唯一约束生效、SLA 策略按客户/优先级可索引查询
T2：服务台领域服务与 API - 实现客户、联系人、合同、工单、SLA 策略与事件的 REST 接口与领域服务，包含工单状态机、分派、SLA 暂停/恢复、满意度与统计。；优先级：critical；依赖：T1；需按依赖执行；输入：V20 表结构、Perm.TICKET_* 权限、AuditService；输出：servicedesk/TicketController.java、servicedesk/TicketService.java；验收：工单状态非法转换返回 INVALID_STATE_TRANSITION、非本组织工单按 ID 访问返回 NOT_FOUND、关闭工单写入满意度和审计日志
T3：风险合规数据模型与迁移 - 落地 risk、risk_control、compliance_evidence 三张表，支持固有/剩余风险、状态机、证据哈希与只读锁定。；优先级：high；可并行；输入：需求第 38 章；输出：V21__risk_compliance.sql；验收：证据锁定字段存在且默认未锁定、风险等级与到期时间可查询、唯一约束防止控制项重复编号
T4：风险合规领域服务与 API - 实现风险登记、控制项、证据上传元数据、访问复核与审计报告脱敏接口。；优先级：high；依赖：T3；需按依赖执行；输入：V21 表结构、Perm.RISK_* 权限；输出：riskcompliance/RiskController.java、riskcompliance/RiskService.java；验收：锁定后的证据不可被替换或删除、跨组织证据访问被拒绝、风险状态转换经过后端校验
T5：资产配置数据模型与迁移 - 落地 asset、configuration_item、asset_relation、license、certificate 五张表，支持生命周期、关系类型与到期提醒。；优先级：high；可并行；输入：需求第 39 章；输出：V22__asset_registry.sql；验收：资产编号唯一、关系类型受约束、证书到期日可索引
T6：资产配置领域服务与 API - 实现资产生命周期状态机、配置项关系维护、删除前生产依赖检查、许可证超配拒绝与证书到期查询。；优先级：high；依赖：T5；需按依赖执行；输入：V22 表结构、Perm.ASSET_* 权限；输出：assetregistry/AssetController.java、assetregistry/AssetService.java；验收：存在生产依赖时删除配置项返回 CONFLICT、许可证已用超过总量时分配被拒绝、资产状态非法跳转被拒绝
T7：集成平台数据模型与迁移 - 落地 oauth_application、api_key、webhook_subscription、webhook_delivery、dead_letter_event 五张表，支持签名密钥、重试计数与死信状态。；优先级：critical；可并行；输入：需求第 42 章；输出：V23__integration_platform.sql；验收：投递记录保留响应码、耗时与尝试次数、死信状态可枚举且可重放、密钥字段仅存哈希
T8：集成平台领域服务与 API - 实现 OAuth 应用与 API Key 管理（密钥仅返回一次）、Webhook 订阅 CRUD、投递记录查询、死信重放接口。；优先级：critical；依赖：T7；需按依赖执行；输入：V23 表结构；输出：integration/IntegrationController.java、integration/IntegrationService.java；验收：API Key 明文只在创建响应出现一次、重复重放同一死信不产生重复投递、非管理员无法读取其他应用的密钥摘要
T9：四个域的集成测试 - 为四个域编写真实 PostgreSQL 集成测试，覆盖租户隔离、权限拒绝、状态机非法转换、幂等与锁定语义。；优先级：critical；依赖：T2, T4, T6, T8；需按依赖执行；输入：ApiTestBase、四个域 API；输出：servicedesk/ServiceDeskTest.java、riskcompliance/RiskComplianceTest.java、assetregistry/AssetRegistryTest.java、integration/IntegrationPlatformTest.java；验收：每组测试至少覆盖一条越权路径与一条状态机路径、测试不使用 mock 数据库、测试可被主 Agent 串行执行通过
T10：前端四个工作台 - 新增服务台、风险合规、资产中心、集成中心页面，接入真实 API，覆盖加载/空/错误/无权限状态并加入导航与路由。；优先级：high；依赖：T2, T4, T6, T8；需按依赖执行；输入：真实端点清单、web/src/api.ts 现有封装风格；输出：web/src/pages/ServiceDesk.tsx、web/src/pages/RiskCompliance.tsx、web/src/pages/AssetRegistry.tsx、web/src/pages/IntegrationCenter.tsx；验收：npm run build 通过、页面无 mock 数据、权限不足时展示只读或提示
T11：Node 异步执行器 - 实现 SLA 计时与超时升级任务、Webhook 投递与重试及死信任务，要求幂等、可恢复、有最大重试次数与日志。；优先级：critical；依赖：T7, T1；需按依赖执行；输入：node-worker/src/jobs 现有模式、V20/V23 表结构；输出：node-worker/src/jobs/sla.ts、node-worker/src/jobs/webhooks.ts；验收：重复执行不产生重复 SLA 事件或重复投递、达到最大重试次数转入死信、任务执行写入 job_executions
T12：集成验证与交付报告 - 主 Agent 串行执行编译、测试、迁移、启动、健康检查与真实 HTTP 端到端场景，汇总证据与未完成项。；优先级：critical；依赖：T9, T10, T11；需按依赖执行；输入：全部子代理结果、build-lock.sh、smoke.sh；输出：交付报告、端到端验证证据；验收：Java 编译与测试通过、前端构建通过、服务健康检查 200、四域真实 HTTP 场景全部成功
风险：
- 四个域并行写迁移与测试会竞争共享文件：通过固定迁移编号与文件所有权规避
- ApiTestBase 的 VOLATILE 清理清单已包含这些表名，若表未创建会被过滤，但漏建表会导致测试静默跳过清理
- 集成测试共享 workos_test 库，并行执行会互相 truncate：必须由主 Agent 串行执行
- 前端与 Node 依赖 Java 端点与表结构，需在批次一完成后再启动，避免接口返工
- Webhook 真实投递需要外部可达地址，本轮以本地可控 HTTP 端点验证，不接入真实第三方
待确认信息：
- SLA 工作时间日历的组织级配置来源（本轮按组织默认工作时间 09:00-18:00、周一至周五实现，可配置字段预留）
- 外部客户门户的身份来源（本轮仅实现内部成员访问，外部门户留作后续迭代）
- 邮件/短信通道的真实供应商凭据（本轮保留适配器接口，不发送真实外部消息）
SubAgent 编排指令：
委派策略：hybrid
Agent D1（服务台域代理）：
- 目标：实现客户服务台与 SLA 域的迁移、领域服务、REST API 与集成测试
- 负责任务：T1、T2
- 工作范围：java-api/src/main/resources/db/migration/V20__service_desk.sql、java-api/src/main/java/com/nexum/workos/servicedesk/、java-api/src/test/java/com/nexum/workos/servicedesk/
- 依赖：无
- 交付物：V20 迁移、TicketController、TicketService、ServiceDeskTest
- 验收标准：工单状态机与 SLA 暂停语义正确、跨租户访问返回 NOT_FOUND、build-lock.sh 编译通过
Agent D2（风险合规域代理）：
- 目标：实现风险登记册、控制项、合规证据与访问复核的迁移、服务、API 与测试
- 负责任务：T3、T4
- 工作范围：java-api/src/main/resources/db/migration/V21__risk_compliance.sql、java-api/src/main/java/com/nexum/workos/riskcompliance/、java-api/src/test/java/com/nexum/workos/riskcompliance/
- 依赖：无
- 交付物：V21 迁移、RiskController、RiskService、RiskComplianceTest
- 验收标准：锁定证据不可修改、风险状态机后端校验、build-lock.sh 编译通过
Agent D3（资产配置域代理）：
- 目标：实现资产生命周期、配置项关系、许可证与证书的迁移、服务、API 与测试
- 负责任务：T5、T6
- 工作范围：java-api/src/main/resources/db/migration/V22__asset_registry.sql、java-api/src/main/java/com/nexum/workos/assetregistry/、java-api/src/test/java/com/nexum/workos/assetregistry/
- 依赖：无
- 交付物：V22 迁移、AssetController、AssetService、AssetRegistryTest
- 验收标准：生产依赖阻止删除、许可证超配拒绝、build-lock.sh 编译通过
Agent D4（集成平台域代理）：
- 目标：实现 OAuth 应用、API Key、Webhook 订阅与投递、死信重放的迁移、服务、API 与测试
- 负责任务：T7、T8
- 工作范围：java-api/src/main/resources/db/migration/V23__integration_platform.sql、java-api/src/main/java/com/nexum/workos/integration/、java-api/src/test/java/com/nexum/workos/integration/
- 依赖：无
- 交付物：V23 迁移、IntegrationController、IntegrationService、IntegrationPlatformTest
- 验收标准：密钥仅返回一次、死信重放幂等、build-lock.sh 编译通过
Agent D5（前端工作台代理）：
- 目标：实现四个新工作台页面并接入真实 API，纳入路由与导航
- 负责任务：T10
- 工作范围：web/src/pages/、web/src/App.tsx、web/src/api.ts
- 依赖：D1、D2、D3、D4
- 交付物：四个页面组件、路由与导航、npm run build 通过
- 验收标准：页面数据来自真实 API、加载/空/错误状态齐备、构建产物成功生成
Agent D6（Node 异步执行器代理）：
- 目标：实现 SLA 计时升级与 Webhook 投递重试死信的异步任务
- 负责任务：T11
- 工作范围：node-worker/src/jobs/、node-worker/src/index.ts
- 依赖：D1、D4
- 交付物：sla.ts、webhooks.ts、任务注册与执行日志
- 验收标准：幂等且不重复投递、超过最大重试进入死信、npm run build 通过
Agent D7（主 Agent 集成验证）：
- 目标：汇总所有子代理结果，串行测试、启动服务并执行真实端到端验收，产出交付报告
- 负责任务：T9、T12
- 工作范围：java-api 测试执行、服务启动与健康检查、artifacts 与交付报告
- 依赖：D5、D6
- 交付物：测试结果、启动证据、端到端验收记录、交付报告
- 验收标准：所有服务健康、四域真实 HTTP 场景通过、未完成项如实记录
执行建议：按 hybrid 策略执行：先由主 Agent 建立共享契约（迁移编号、权限常量、文件所有权、变量命名），再并行启动四个 Java 领域委派；每个委派必须真实写迁移、领域服务和集成测试，并通过 build-lock.sh 编译；四个领域全部返回真实结果后，启动前端工作台与 Node 异步执行器两个委派；最后由主 Agent 串行执行测试、启动服务、运行真实 HTTP 端到端场景，并汇总完成矩阵与未完成项，不得把未验证项标记为完成。
主模型必须根据以上编排启动 SubAgent，而不是只输出计划；按委派依赖拓扑分批调度，只并发执行当前无未完成依赖的委派，避免一次性启动全部委派导致运行时过载。启动前将每个委派的任务、范围、依赖、交付物和验收标准传给对应 SubAgent；等待每个委派返回真实结果后再推进依赖委派，遇到超时或无响应时按相同任务重试一次，仍失败则由主模型接管并记录原因；所有委派收敛后由主模型汇总、验证并继续完成主任务，不得只输出计划或把未完成委派标记为完成。