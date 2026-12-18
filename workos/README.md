# Nexum WorkOS

多组织 / 多工作空间的企业级任务协同平台，包含 Java API、Node Worker 与 React Web 三部分。

## 目录

| 目录 | 说明 | 默认端口 |
| --- | --- | --- |
| `java-api` | Spring Boot 主 API（认证、组织、项目、任务、审计、运营） | 8080 |
| `node-worker` | 提醒 / 邮件等后台任务与 SSE 实时推送 | 8090 |
| `web` | React + Vite 前端（Nexum WorkOS 控制台） | 5173 |

## 本地启动

```bash
# 1. 数据库（PostgreSQL 容器，映射到 35432）
docker start workos-db

# 2. 主 API（JDK 21，Flyway 自动迁移）
cd java-api
JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn package -DskipTests
WORKOS_DB_URL=jdbc:postgresql://localhost:35432/workos \
  $(/usr/libexec/java_home -v 21)/bin/java -jar target/workos-api-0.1.0.jar

# 3. Worker（SSE + 自动任务）
cd ../node-worker && npm start

# 4. 前端
cd ../web && npm install && npm run dev   # http://localhost:5173
```

Vite 开发服务器已将 `/api` 代理到 `http://localhost:8080`、`/events` 代理到 `http://localhost:8090`，
可用 `WORKOS_API_URL` / `WORKOS_WORKER_URL` 覆盖。

## 前端功能

- 登录 / 注册 / 忘记密码（开发模式直接返回重置令牌）
- 我的工作台：待办指标、7 日完成趋势、最近活动、待办列表
- 项目：项目列表与创建、看板 / 列表 / 统计三视图、任务创建与状态流转、成员负载
- 任务详情：状态机流转（阻塞 / 取消需填原因）、负责人、优先级、进度、标签、子任务、依赖、评论、操作动态
- 组织：成员邀请与移除、部门与团队、工作空间、部门维度统计、新建组织
- 通知：未读角标、SSE 实时推送、全部已读、跳转任务
- 设置：个人资料、时区语言视图偏好、修改密码、会话撤销、退出所有设备
- 运营与审计（平台管理员）：运营指标、审计日志、登录日志、公告、功能开关、后台任务

## 压测与容量

```bash
bash script/loadtest.sh        # 造数 5000 任务 + 七场景压测（read/deep/write/comment/ops/approve/mixed）
curl -s localhost:8080/api/admin/perf/summary -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data'
```

- 运行指标：按路由统计 p50/p95/p99、错误数、并发峰值，并暴露 Hikari 连接池状态（仅平台管理员）
- 幂等写入：`POST /tasks`、`/tasks/{id}/subtasks`、`/tasks/{id}/comments` 支持 `Idempotency-Key`，重复提交只落库一次
- 容量结论与调优参数见 [docs/performance-capacity.md](docs/performance-capacity.md)

## 端到端验证

```bash
bash script/smoke.sh          # 后端 25 个真实 HTTP 场景
bash script/loadtest.sh       # 压测：造数 + 七场景吞吐/延迟（SCENARIOS/EXTRA_SCENARIOS 可选场景）
cd web && npm run build       # 前端类型检查 + 生产构建
```
