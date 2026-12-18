# 阶段 C：压测与容量加固

本阶段目标是把 WorkOS 从「功能可用」推进到「可承压、可观测、可重复压测」：
补齐重复提交防护、补上高频读路径索引、修正 SSE 推送缺陷，并提供一套可复现的压测脚本与运行观测接口。

## 一、交付内容

| 能力 | 位置 | 说明 |
| --- | --- | --- |
| 幂等键 | `java-api/.../service/IdempotencyService.java` | 客户端在 POST 上携带 `Idempotency-Key` 时，重复提交只落库一次 |
| 幂等表与索引 | `java-api/src/main/resources/db/migration/V5__performance_hardening.sql` | `idempotency_keys` 表 + 3 个读路径索引 |
| 运行指标 | `java-api/.../observability/RequestMetrics.java`、`RequestMetricsFilter.java` | 按路由统计 p50/p95/p99、错误数、并发峰值，慢请求告警日志 |
| 观测接口 | `java-api/.../web/PerfController.java` | `GET /api/admin/perf/summary`（平台管理员）返回指标与连接池状态 |
| 并发冲突语义 | `java-api/.../common/GlobalExceptionHandler.java` | 乐观锁/悲观锁冲突由 500 改为 409 |
| 容量配置 | `java-api/src/main/resources/application.yml` | Tomcat 线程/连接、Hikari 池、JPA 批量写入均可用环境变量覆盖 |
| SSE 稳态 | `node-worker/src/sse.ts`、`config.ts`、`db.ts` | 修掉重复推送、推送批并发化、连接池与并发可配置、健康检查暴露连接数 |
| 分页总数缓存 | `java-api/.../service/CountCache.java` | `count(*)` 走 3s 短 TTL 缓存，列表接口吞吐约 +40% |
| 压测工具 | `script/loadtest.mjs`、`script/loadtest.sh`、`script/seed-volume.sql` | 真实 HTTP 压测、造数、指标采集一条命令完成 |
| 前端幂等 | `web/src/api.ts` + 任务/评论/子任务提交点 | 双提交不再产生重复数据 |

## 二、幂等语义

`POST /api/tasks`、`POST /api/tasks/{id}/subtasks`、`POST /api/tasks/{id}/comments` 支持 `Idempotency-Key` 请求头（最长 128 字符）：

1. 首次请求写入 `in_progress` 占位记录，业务完成后回填完整响应体；
2. 重试请求命中已完成记录时直接重放首次响应（逐字段一致），不会重复写入；
3. 并发同键请求命中 `in_progress` 时返回 `409 CONFLICT`，客户端稍后重试即可拿到首次结果；
4. 同一个 key 携带不同请求体返回 `409`，防止误重放；
5. 业务失败时释放占位记录，允许客户端重试；
6. 不携带请求头时行为与之前完全一致，向后兼容。

实测（20 个并发同键请求）：`200 × 8`（1 次真实写入 + 7 次重放）、`409 × 12`（并发占位中），最终落库任务数 **1**。

## 三、压测方法与结果

### 环境

- 服务端：JDK 21、Spring Boot 单体 API（Tomcat 200 线程、Hikari 20 连接）、Node worker 同机运行
- 数据库：PostgreSQL 16（Docker，映射 35432），`shared_buffers=128MB`
- 压测机：macOS，10 物理核；客户端、服务端、数据库同机运行（因此数值偏保守，且受本机其它进程影响）
- 数据量：单项目 5000 任务 + 1500 评论，深分页场景取 `page=40&size=50`
- 工具：`script/loadtest.mjs`（Node 并发客户端，真实 HTTP）

### 场景与吞吐（每场景 10s，5000 任务项目）

| 场景 | 并发 | RPS | 错误率 | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- | --- |
| 列表 + 详情（read） | 10 | 883 | 0% | 11ms | 18ms | 24ms |
| 列表 + 详情（read） | 25 | 832 | 0% | 25ms | 66ms | 94ms |
| 深分页（deep，offset 2000） | 10 | 378 | 0% | 25ms | 44ms | 66ms |
| 深分页（deep，offset 2000） | 25 | 450 | 0% | 53ms | 86ms | 107ms |
| 创建任务（write，带幂等键） | 10 | 213 | 0% | 43ms | 79ms | 118ms |
| 创建任务（write，带幂等键） | 25 | 244 | 0% | 101ms | 144ms | 165ms |
| 评论写入（comment） | 10 | 687 | 0% | 13ms | 23ms | 33ms |
| 评论写入（comment） | 25 | 719 | 0% | 29ms | 73ms | 103ms |
| 混合读写（mixed 3:1） | 10 | 406 | 0% | 17ms | 60ms | 94ms |
| 混合读写（mixed 3:1） | 25 | 366 | 0% | 54ms | 155ms | 242ms |

服务端自观测（同一轮压测聚合，`GET /api/admin/perf/summary`）：

| 路由 | 请求数 | p50 | p95 | p99 | max |
| --- | --- | --- | --- | --- | --- |
| `GET /api/tasks` | 45549 | ≤20ms | ≤75ms | ≤100ms | 355ms |
| `POST /api/tasks/{id}/comments` | 14084 | ≤20ms | ≤75ms | ≤100ms | 220ms |
| `GET /api/tasks/{id}` | 8584 | ≤20ms | ≤75ms | ≤100ms | 160ms |
| `POST /api/tasks` | 6530 | ≤75ms | ≤150ms | ≤250ms | 413ms |

### 列表总数缓存的效果（同机 A/B，并发 10，各 8s）

`EXPLAIN ANALYZE` 显示 5000 条任务的项目上 `count(*)` 单次 **3.8ms**，而列表查询本身只要 0.235ms，
计数是列表接口最贵的单条 SQL。加 3s TTL 缓存后：

| 项目规模 | 优化前 RPS | 优化后 RPS | 优化后 p95 |
| --- | --- | --- | --- |
| 5000 任务 | 483 / 575 | 783 / 884 | 22ms / 18ms |
| 300 任务（对照） | 792 / 814 | 973 | 16ms |

代价是分页总数最多陈旧一个 TTL（默认 3s），`workos.perf.count-cache-ttl-ms=0` 可关闭。

### 稳定性

- 45s 混合压测（并发 20）：21001 请求、466 RPS、0 错误、p95 102ms，进程 RSS 311MB → 255MB（压测后 GC 回落，无增长趋势）；结束后连接池 `active=0`、`awaiting=0`，无连接泄漏
- SSE：100 个并发连接（`sseClients=100`）推送 50 条通知，`sse.push_failed=0`

### 回归验证

| 验证项 | 结果 |
| --- | --- |
| `mvn test`（真实 PostgreSQL 集成测试） | 22 passed（新增幂等 3 例、列表计数缓存 2 例） |
| `bash script/smoke.sh` | 25 个端到端场景全部通过 |
| `cd web && npm run build` | 类型检查 + 生产构建通过 |
| `cd node-worker && npm run typecheck` | 通过 |
| 幂等并发（20 并发同键） | 1 次落库，其余重放或 409 |

## 四、本阶段修复的缺陷

1. **SSE 重复推送**：游标用 JS `Date`（毫秒）保存，Postgres `timestamptz` 是微秒精度，同一通知会被反复推送。改为用 `created_at::text` 作为游标，并按 `created_at, id` 稳定排序；实测同一通知只推一次。
2. **SSE 推送串行 + 池耗尽风险**：原实现单循环串行查询，连接数增长时一轮推不完。改为分批并发（`WORKOS_SSE_CONCURRENCY`，默认 20）+ 上一轮未结束跳过本轮。
3. **幂等响应信封不一致**：重放响应缺少 `data/error/traceId` 信封，与正常响应结构不同。改为保存完整信封。
4. **乐观锁冲突暴露为 500**：并发编辑同一任务时 JPA `@Version` 抛出的冲突被兜底处理成 500。现映射为 `409 CONFLICT`，客户端可安全重试。
5. **列表总数重复计算**：`count(*)` 每次请求都执行且占总耗时的大头，改为 3s 短 TTL 缓存（见上一节 A/B）。
6. **连接池与线程池无配置**：池大小、连接超时、Tomcat 线程数、JPA 批量写入均硬编码默认值，现全部可用环境变量覆盖。
7. **SSE 增量扫描缺索引**：`notifications (user_id, created_at asc)` 缺失，推送查询需回表排序，已补索引。

## 五、容量建议

| 配置项 | 默认 | 建议 |
| --- | --- | --- |
| `WORKOS_DB_POOL` | 20 | 与 PG 可用连接数匹配；单实例 20~40，压到 PG `max_connections` 的 1/3 以内。阶段 D 实测 10→20 为吞吐平台期，5 时读吞吐掉 22%~30% |
| `WORKOS_TOMCAT_THREADS` | 200 | 不超过「DB 池 × 平均每请求查询数」的 10 倍，避免线程空等连接 |
| `WORKOS_DB_CONNECTION_TIMEOUT` | 3000ms | 小于网关超时，快速失败暴露瓶颈 |
| `WORKOS_COUNT_CACHE_TTL_MS` | 3000 | 分页总数缓存；对实时性敏感的报表场景可设为 0 |
| `WORKOS_SESSION_TOUCH_SECONDS` | 60 | 会话最近活跃时间刷新节流；调大进一步降低写放大，代价是活跃时间精度变粗 |
| `WORKOS_SSE_CONCURRENCY` | 20 | 约等于 worker 连接池的 2 倍；SSE 连接数上千时上调 tick 间隔而不是并发数 |
| `WORKOS_WORKER_DB_POOL` | 10 | 与 SSE 并发及后台作业数匹配 |

单实例参考容量（本机实测口径，5000 任务项目）：读多写少场景 **800+ RPS**、p95 < 70ms；评论写入 **700 RPS**；
创建任务 **210~240 RPS**（写路径含审计、通知、事件与索引维护）。
生产环境应把数据库独立部署并给出 ≥4 核，再按上表线性扩容。

## 六、已知限制与后续方向

1. 分页总数已加 3s 缓存，但深分页仍是 `offset` 扫描：offset 2000 时 RPS 约为首页的一半（450 vs 883）。数据量再上一个量级应改为基于游标（`created_at, id`）的「加载更多」。
2. 鉴权链路每请求 5 次权限查询（平台管理员 / 成员 / 自定义角色 / 会话 / 用户）。进一步优化可对 `CurrentUser` 做 5~10s 短 TTL 缓存，代价是权限变更最长延迟同 TTL。
3. 本次压测的客户端、服务端、数据库同机跑在 10 核笔记本上，并发 50 以上时受本机 CPU 争用影响，数值只能作为同口径横向对比，不能当作生产容量承诺。
4. 幂等记录目前仅清理靠 `expires_at` 过滤，尚无定时清理任务；建议随 worker 增加每日清理过期键的作业。

## 七、复现方式

```bash
# 1. 启动数据库与 API（见 README「本地启动」）
# 2. 一条命令完成：注册账号 → 建项目 → 灌 5000 条任务 → 五场景压测 → 读服务端指标
bash script/loadtest.sh

# 单独跑某个场景
TOKEN=xxx PROJECT_ID=yyy SCENARIO=deep CONCURRENCY=25 DURATION=15 node script/loadtest.mjs

# 查看运行指标（需平台管理员）
curl -s localhost:8080/api/admin/perf/summary -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data'
```

---

# 阶段 D：性能优化

阶段 C 建立了可重复压测与观测能力后，本阶段按「先测量、再改、改完同口径复测」的顺序做了一轮端到端优化。
所有 A/B 都是同一台机器、同一份 `script/loadtest.mjs`、真实 PostgreSQL，对照组与实验组交替执行，避免机器负载漂移造成误判。

## 一、优化项与证据

| # | 优化点 | 位置 | 改动 | 实测效果 |
| --- | --- | --- | --- | --- |
| 1 | 会话最近活跃时间节流 | `security/AuthService#touch`、`application.yml` | 每请求的 `user_sessions` 全字段 UPDATE 改为「距上次刷新不足 `workos.auth.session-touch-seconds`（默认 60s）直接跳过」，否则只做单列条件更新 | 列表 **+64%~99%**、详情 **+26%~50%**、评论 **+2%~56%**、`/auth/me` **+31%**（见 1.1） |
| 2 | 任务位置索引 | `db/migration/V6__tasks_position_index.sql`、`service/TaskService#nextPosition` | 建 `tasks (project_id, position desc) where deleted_at is null` 部分索引，`select max(position)` 补 `deleted_at is null` 谓词 | 单次 SQL **34.4ms → 0.066ms**（约 520 倍），写场景 **+100%~170%**（见 1.2） |
| 3 | 连接池调优结论 | `application.yml`（`WORKOS_DB_POOL`） | 5 / 10 / 20 三档实测，20 为吞吐平台期，保持默认 20 | 5 时读吞吐 **-22%~-30%**、写 **-28%**（见 1.3，未改默认值） |
| 4 | 短 TTL 列表计数缓存 | `service/CountCache` | 阶段 C 已落地，本阶段复测确认仍生效 | 同口径下列表 p95 稳定在 30ms 内（见 1.4） |

### 1.1 会话最近活跃时间节流（A/B，5000 任务项目）

`pg_stat_statements` 显示，压测期间最高频的写 SQL 是
`update user_sessions set ... where id = ?`：每个已登录请求都会执行一次，单次 3.7ms，
且所有并发请求都锁同一行。`pgbench` 对照：同一行更新 **2822 tps**，不同行 **8629 tps**——
这意味着会话行是全链路的写串行点。

改为「60s 内不写库 + 单列条件更新」后，对照 / 实验交替 A/B：

| 场景 | 并发 | 优化前 RPS | 优化后 RPS | 提升 |
| --- | --- | --- | --- | --- |
| 列表 | 10 / 25 / 50 | 601 / 616 / 707 | 1195 / 1110 / 1158 | +99% / +80% / +64% |
| 详情 | 10 / 25 / 50 | 868 / 1052 / 1272 | 1305 / 1379 / 1606 | +50% / +31% / +26% |
| 评论写入 | 10 / 25 / 50 | 687 / 892 / 600 | 984 / 909 / 936 | +43% / +2% / +56% |
| `/auth/me` | 10 / 25 | 1457 / 1765 | 1911 / 2301 | +31% / +31% |

- 读路径 p95 几乎减半（列表 18ms → 9ms，详情 16ms → 8ms）。
- 代价：「最近活跃时间」精度降为分钟级；登录、登出、撤销会话仍写完整时间戳。
- 写场景首轮 A/B 出现 -6%~-26% 的「回退」，复测定位是**写场景本身的方差 + 数据集增长**（写压测会持续造数，
  项目任务数从 5000 涨到 7 万+，`max(position)` 全表扫描变慢），与节流无关；补索引后交替 A/B 差异收敛到 ±5%（见 3.1）。

### 1.2 任务位置索引（写路径最大单点）

`EXPLAIN (ANALYZE, BUFFERS)` 原始计划：

```
Aggregate  (cost=3567.53..3567.54 rows=1) (actual time=12.549..12.552 rows=1)
  Buffers: shared hit=2373
  ->  Seq Scan on tasks  (cost=0.00..3386.22 rows=72520) (actual time=0.005..7.803 rows=74192)
        Filter: (project_id = '...')
        Rows Removed by Filter: 7830
Execution Time: 12.581 ms
```

并发下该语句被放大到 **34.4ms/次**（buffer 争用 + 全表扫），占写场景数据库总耗时的 99%。
补部分索引后同一语句 **0.066ms/次**，写场景（92k 任务项目，同一数据集前后对照）：

| 写场景 | 优化前 RPS | 优化后 RPS | 优化前 p95 | 优化后 p95 |
| --- | --- | --- | --- | --- |
| 并发 10 | 146（181 单跑） | 419 / 589 / 620 | 80~98ms | 21~36ms |
| 并发 25 | 200（175~314） | 631 / 677 / 638 | 175~314ms | 49~54ms |

注意：`position` 仍由「读最大值 + 10」生成，并发插入可能拿到相同 position（仅影响同位置排序的稳定性，
不影响正确性）。需要严格单调时应改为序列或 `insert ... select` 单语句。

### 1.3 连接池档位（92k 任务项目，并发 25）

| `WORKOS_DB_POOL` | 列表 | 详情 | 评论 | 写 |
| --- | --- | --- | --- | --- |
| 5 | 771 | 1160 | 715 | 432 |
| 10 | 977 | 1506 | 914 | 540 |
| 20 | **989** | **1609** | **1019** | **600** |

10 → 20 已进入平台期，5 会让读吞吐掉 22%~30%。默认值维持 20；
数据库独立部署时可以按 PG 连接上限的三分之一继续上调。

### 1.4 列表计数缓存复测

同口径下列表接口 p95 稳定在 29~30ms（并发 25），与阶段 C 的 +40% 结论一致，未出现缓存击穿。

## 二、优化后全场景矩阵（5505 任务项目，每档 2 轮取均值）

| 场景 | 并发 | 优化前 RPS（阶段 C） | 优化后 RPS | 优化后 p50 / p95 / p99 | 提升 |
| --- | --- | --- | --- | --- | --- |
| 列表 | 10 | 883 | 1172 | 8 / 14 / 19ms | +33% |
| 列表 | 25 | 832 | 1352 | 17 / 29 / 39ms | +62% |
| 详情 | 10 | — | 1431 | 7 / 10 / 12ms | — |
| 详情 | 25 | — | 1538 | 16 / 24 / 31ms | — |
| 列表+详情 | 10 | 883 | 1178 | 8 / 12 / 17ms | +33% |
| 列表+详情 | 25 | 832 | 1495 | 16 / 25 / 31ms | +80% |
| 深分页（offset 2000） | 10 | 378 | 478 | 21 / 31 / 38ms | +26% |
| 深分页（offset 2000） | 25 | 450 | 516 | 47 / 72 / 86ms | +15% |
| 评论写入 | 10 | 687 | 1180 | 8 / 12 / 16ms | +72% |
| 评论写入 | 25 | 719 | 1268 | 19 / 28 / 34ms | +76% |
| 混合读写 3:1 | 10 | 406 | 871 | 8 / 26 / 46ms | +115% |
| 混合读写 3:1 | 25 | 366 | 1015 | 20 / 49 / 59ms | +177% |
| 创建任务（含幂等键） | 10 | 213 | 441 | 19 / 43 / 77ms | +107% |
| 创建任务（含幂等键） | 25 | 244 | 667 | 36 / 49 / 62ms | +173% |

全场景 **0 错误**；`pg_stat_statements` 中已无单条 SQL 占据写路径 90% 以上耗时。

## 三、回归验证

| 验证项 | 结果 |
| --- | --- |
| `mvn test`（JDK 21，真实 PostgreSQL） | 24 个用例全部通过（新增 `SessionTouchThrottleTest`、`TaskListCountCacheTest`） |
| `bash script/smoke.sh` | 25 个端到端场景全部通过（`exit=0`） |
| Flyway | `V6__tasks_position_index.sql` 在既有库上增量应用成功（`success=t`） |

### 3.1 写场景方差复核（会话节流前后交替 A/B）

| 并发 | 节流关闭（旧行为）RPS | 节流开启 RPS | 结论 |
| --- | --- | --- | --- |
| 10 | 278 / 439 | 279 / 462 | 无显著差异（±5%） |
| 25 | 568 / 585 | 536 / 567 | 无显著差异（±5%） |

同组 A/B 中读场景提升 18%~19%，说明节流收益集中在读路径，写路径由 1.2 的索引承担。

## 四、已知限制

1. 写路径剩下的成本主要在审计日志、通知、`recalcParent` 与 JPA 脏检查，已不是单条 SQL 能解决的；
   再上一个量级应把审计与通知改为异步（当前 `AuditService`/`NotificationService` 在事务内同步写）。
2. `position` 的并发唯一性未做约束，见 1.2 说明。
3. 本节所有数值仍是「客户端 + 服务端 + 数据库同机」口径，只可用于同机横向对比。

---

# 阶段 E：交付中心（里程碑 / 审批 / 运营摘要 / 异步导出）

交付中心给系统加了 4 条新路径：里程碑聚合（读）、审批门禁（写 + 状态历史 + 审计 + 通知）、
运营摘要（12 项聚合）、异步导出（后台线程 + 大结果集落盘）。本阶段的压测目标是回答两件事：

1. 新增的写路径（审批）与聚合读路径（运营摘要）会不会拖慢主链路；
2. 导出任务的「创建 → 排队 → 执行 → 完成」在并发下会不会丢任务。

## 一、压测场景

`script/loadtest.mjs` 新增 3 个场景，`script/loadtest.sh` 默认执行 `read deep write comment ops approve mixed`，
`EXTRA_SCENARIOS=export` 可追加导出场景（会真实写文件，默认只在第 4 步做单次抽样）。

| 场景 | 请求链路 | 说明 |
| --- | --- | --- |
| `ops` | `GET /projects/{id}/ops-summary` | 项目级 12 项 SLA 指标 + 负责人分页；服务端 10s 缓存 |
| `approve` | `POST /tasks` → `PUT /tasks/{id}` → `POST /tasks/{id}/approvals` | 每轮 3 个请求，覆盖幂等键、状态历史、审计与通知 |
| `export` | `POST /projects/{id}/exports` → 轮询 `GET /exports/{id}` 到 succeeded | 5000+ 行 CSV 落盘，端到端耗时 |

## 二、结果（5000 任务项目，每档 10s，本机同机口径）

| 场景 | 并发 | RPS | 错误率 | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- | --- |
| 运营摘要（ops，修复后） | 10 | 1932 | 0% | 4.7ms | 7.4ms | 11.5ms |
| 运营摘要（ops，修复后） | 25 | 2420 | 0% | 9.4ms | 14.7ms | 21.4ms |
| 运营摘要（ops，修复前） | 10 | 250 | 0% | 40ms | 54ms | 62ms |
| 运营摘要（ops，修复前） | 25 | 169 | 0% | 140ms | 195ms | 352ms |
| 审批全链路（approve） | 10 | 221 | 0% | 43ms | 56ms | 81ms |
| 审批全链路（approve） | 25 | 265 | 0% | 92ms | 119ms | 132ms |
| 异步导出（export，并发 4） | 4 | 27.5 job/s | 0% | 131ms | 246ms | 298ms |

导出一轮 8s 共 223 个任务，**223 个全部 succeeded，0 个停在 queued**，单任务 5000+ 行 CSV。

## 三、压测发现的两处缺陷（已修复）

### 3.1 导出任务静默丢失（严重）

**现象**：8 个并发创建请求里，约一半返回 200 但任务永远停在 `queued`（`attempts=0`，无错误信息），
前端表现为「导出中」不结束。修复前实测：8 个并发创建，4 个永久卡住。

**根因**：`ExportService#create` 是 `@Transactional`，却在事务内直接 `executor.execute(...)`。
后台线程抢在事务提交前执行 `find(jobId)`，读不到未提交记录，命中 `if (job == null) return;`
——任务被静默丢弃，队列里再没有第二次调度机会（启动期的 `ExportRecoveryRunner` 只兜底进程重启）。

**修复**（`service/ExportService.java`）：

1. 事务内注册 `TransactionSynchronization#afterCommit` 回调，**提交成功后才投递**；非事务上下文直接投递；
2. `run()` 读取任务改用 `findWithRetry`：最多 5 次、间隔 100ms，容忍极短的可见性延迟；
3. 重试后仍不存在则打 `error` 日志，不再静默返回，避免同类问题再次隐身。

**验证**：修复后 export 场景 223/223 succeeded、0 错误；修复前的同一脚本 8 请求 4 个 408（轮询超时）。

### 3.2 运营摘要缓存 100% 不命中

**现象**：`ops` 场景并发 25 时 RPS 掉到 169、p95 195ms、p99 352ms，明显低于其它读接口。

**根因**：`OpsService` 以「项目 + 时间窗 + 分页」作缓存键，而 `DeliveryController` 默认
`to = Instant.now()`，**每次请求的键都不同**，10s TTL 缓存从未命中，12 项聚合每次都全量打到 PostgreSQL。

**修复**（`web/DeliveryController.java`）：默认时间窗对齐到整分钟
（`Instant.now().truncatedTo(ChronoUnit.MINUTES)`），同一分钟内的请求共享同一缓存键；
调用方显式传 `from/to` 时行为不变。

**验证**：ops 并发 10 由 250 → 1932 RPS（p95 54ms → 7.4ms），并发 25 由 169 → 2420 RPS（p95 195ms → 14.7ms）。

### 3.3 任务分配给他人直接 500（压测顺带发现，非交付中心代码）

**现象**：冒烟脚本第 10 步「创建任务并指派给项目成员」返回 `INTERNAL_ERROR`。
`ERROR: null value in column "created_at" of relation "notifications" violates not-null constraint`。

**根因**：`domain/Notification.java` 把 `@CreationTimestamp` 写在了 `dedupeKey` 字段上（`createdAt` 上没有），
Hibernate 生成的插入语句变成 `values (?,?,localtimestamp,...)`：`created_at` 传 null、`dedupe_key` 被写成当前时间。
只要走到「分配任务给其他成员 → 同步写通知」这条路径就必然 500，属于主链路缺陷（此前压测场景都不指定负责人，故未暴露）。

**修复**：把 `@CreationTimestamp` 移回 `createdAt`，`dedupeKey` 保持由业务显式传入。

**验证**：新增 `assignTaskNotifiesAssignee` 用例——反向验证时（还原注解位置）该用例复现同一 500，修复后通过；
`script/smoke.sh` 第 10 步恢复正常，接收方 `GET /api/notifications` 能读到 `task.assigned`。

## 四、验证清单

| 验证项 | 结果 |
| --- | --- |
| `mvn test`（JDK 21，真实 PostgreSQL + Flyway V7/V8） | 36 个用例全部通过，新增 `DeliveryCenterTest` 12 例 |
| `bash script/loadtest.sh`（一条命令） | 7 场景 + 导出/摘要抽样，全部 0 错误 |
| `bash script/smoke.sh` | 31 个端到端场景通过（新增 24~29 交付中心 6 步） |
| 导出并发压测 | 223/223 succeeded，无 queued 残留 |
| 集成测试覆盖的硬约束 | 绕过审批直改状态 409、驳回需原因、审批幂等键重放、验收门禁、跨组织 403、观察者不可审批 |

`DeliveryCenterTest` 覆盖：交付状态流默认 8 状态 / 4 条门禁边、审批门禁与幂等重放、验收后进度置 100、
里程碑任务聚合与任务筛选、附件元数据校验、运营摘要聚合与时间窗稳定性、异步导出 CSV 表头与行数、
并发导出全部成功、任务分配通知、跨组织隔离、观察者权限。

## 五、已知限制

1. 审批是纯写路径：25 并发 p95 119ms，成本集中在状态历史、审计日志与通知的同步写入（与阶段 D 的写路径结论一致，异步化是下一步）。
2. 导出线程池单实例 core 2 / max 4 / 队列 200，约 27 job/s（5000 行/任务）；队列满时创建接口保留 `queued` 并返回可重试入口，需要更高吞吐应把导出拆到独立 worker。
3. 运营摘要缓存为进程内 10s TTL、键不含用户（先鉴权后读缓存，不会跨用户越权），多实例部署时各实例缓存独立，看板数字最多相差一个 TTL。
4. 并发导出回归用例（`concurrentExportsAllSucceed`）在 MockMvc 单事务提交下无法稳定复现原始竞态，它锁定的是「并发创建必须全部成功」的行为期望；原始缺陷的证据来自真实 HTTP 压测（8 请求 4 卡死）。
